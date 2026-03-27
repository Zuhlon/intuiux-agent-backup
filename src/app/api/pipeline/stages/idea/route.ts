import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { LLM } from '@/lib/zai';
import { detectProductType, getProductTypeLabel } from '@/lib/pipeline-config';
import { extractIdeaFromText, formatIdeaAsMarkdown } from '@/lib/idea-extractor';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { sessionId, inputText, correction } = body;

    if (!sessionId || !inputText) {
      return NextResponse.json({
        success: false,
        error: 'Missing sessionId or inputText'
      }, { status: 400 });
    }

    const ideaStage = await db.pipelineStage.findFirst({
      where: { sessionId, stageName: 'idea' }
    });

    if (!ideaStage) {
      return NextResponse.json({
        success: false,
        error: 'Idea stage not found'
      }, { status: 400 });
    }

    await db.pipelineStage.update({
      where: { id: ideaStage.id },
      data: {
        status: 'processing',
        startedAt: new Date(),
        inputData: JSON.stringify({ inputText, correction })
      }
    });

    // ═══════════════════════════════════════════════════════════════
    // STEP 1: Extract structured data using idea-extractor
    // ═══════════════════════════════════════════════════════════════
    const extractedIdea = extractIdeaFromText(inputText);

    // ═══════════════════════════════════════════════════════════════
    // STEP 2: Enrich with LLM for better descriptions
    // ═══════════════════════════════════════════════════════════════
    const llm = new LLM();

    const enrichPrompt = `Ты — старший UX-исследователь. Улучшай и обогащай структуру идеи продукта.

ИЗВЛЕЧЁННЫЕ ДАННЫЕ:
- Название: "${extractedIdea.name}"
- Описание: "${extractedIdea.description}"
- Отрасль: "${extractedIdea.industry}" → "${extractedIdea.subIndustry}"
- Аудитория: "${extractedIdea.userTypes}"
- Функции: ${JSON.stringify(extractedIdea.functions)}
- Ценность: "${extractedIdea.valueProposition}"

USER STORIES (УЖЕ ИЗВЛЕЧЕНЫ):
${extractedIdea.userStories.map((us, i) => 
  `US-${i + 1}: Как ${us.role}, я хочу ${us.want}, чтобы ${us.benefit}`
).join('\n')}

ЗАДАЧА:
1. Улучши описание продукта (сделай более понятным)
2. Добавь problem и solution на основе функций
3. НЕ меняй userStories - они уже извлечены!
4. НЕ меняй функции - они уже извлечены!

Ответь в формате JSON:
{
  "title": "Название продукта",
  "problem": "Какую проблему решает (на основе функций)",
  "solution": "Как продукт решает проблему",
  "summary": "Резюме в 2-3 предложениях",
  "searchKeywords": ["ключевое слово 1", "ключевое слово 2"]
}

Важно: отвечай ТОЛЬКО валидным JSON.`;

    let enrichedData = {
      title: extractedIdea.name,
      problem: '',
      solution: extractedIdea.description,
      summary: extractedIdea.description,
      searchKeywords: [] as string[]
    };

    try {
      const response = await llm.chat({
        messages: [{ role: 'user', content: enrichPrompt }],
        temperature: 0.3
      });

      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        enrichedData = { ...enrichedData, ...parsed };
      }
    } catch (llmError) {
      console.log('[Idea] LLM enrichment failed, using extracted data');
    }

    // ═══════════════════════════════════════════════════════════════
    // STEP 3: Combine extracted + enriched data
    // ═══════════════════════════════════════════════════════════════
    const ideaData = {
      // Basic info
      title: enrichedData.title || extractedIdea.name,
      name: extractedIdea.name,
      description: extractedIdea.description,
      problem: enrichedData.problem || `Пользователям нужны: ${extractedIdea.functions.slice(0, 3).join(', ')}`,
      solution: enrichedData.solution || extractedIdea.description,
      summary: enrichedData.summary || extractedIdea.description,

      // Industry
      industry: extractedIdea.industry,
      industryContext: extractedIdea.industryContext,
      subIndustry: extractedIdea.subIndustry,
      marketContext: extractedIdea.marketContext,

      // Audience
      targetAudience: extractedIdea.userTypes,
      userTypes: extractedIdea.userTypes,

      // Functions (for CJM touchpoints & actions)
      keyFeatures: extractedIdea.functions,
      functions: extractedIdea.functions,

      // Value
      valueProposition: extractedIdea.valueProposition,
      keyValue: extractedIdea.valueProposition,

      // ═══════════════════════════════════════════════════════════
      // USER STORIES - CRITICAL FOR CJM!
      // Format: { role, want, benefit, source, acceptanceCriteria }
      // ═══════════════════════════════════════════════════════════
      userStories: extractedIdea.userStories.map((us, i) => ({
        id: `US-${i + 1}`,
        role: us.role,
        action: us.want,      // CJM использует это как userActions
        want: us.want,
        goal: us.benefit,     // CJM использует это как goals персоны
        benefit: us.benefit,
        source: us.source,
        acceptanceCriteria: us.acceptanceCriteria || []
      })),

      // Use Cases (for CJM scenarios)
      useCases: extractedIdea.useCases.map((uc, i) => ({
        id: `UC-${i + 1}`,
        description: uc
      })),

      // Functional Requirements (for CJM features)
      functionalRequirements: extractedIdea.functionalRequirements.map((fr, i) => ({
        id: `FR-${i + 1}`,
        name: fr.feature,
        description: fr.description,
        priority: fr.priority,
        source: fr.source,
        details: fr.details
      })),

      // Risks (for CJM pain points)
      risks: extractedIdea.risks,
      difficulties: extractedIdea.difficulties,

      // Hypotheses (for CJM opportunities)
      hypotheses: extractedIdea.hypotheses.map((h, i) => ({
        id: `H-${i + 1}`,
        type: h.type,
        hypothesis: h.hypothesis,
        validation: h.validation,
        priority: h.priority
      })),

      // JTBD (for CJM context)
      jtbd: extractedIdea.jtbd,

      // MVP Scope
      mvpScope: extractedIdea.mvpScope,
      poInsights: extractedIdea.poInsights,

      // Keywords for search
      searchKeywords: enrichedData.searchKeywords || extractedIdea.functions.slice(0, 5),

      // Extraction log for debugging
      extractionLog: extractedIdea.extractionLog
    };

    // Detect product type
    const productType = detectProductType(
      inputText + ' ' +
      (ideaData.title || '') + ' ' +
      (ideaData.industry || '') + ' ' +
      (ideaData.functions?.join(' ') || '')
    );

    // Update session
    await db.pipelineSession.update({
      where: { id: sessionId },
      data: {
        productType: productType,
        name: ideaData.title?.substring(0, 50) || `Проект ${new Date().toLocaleDateString('ru-RU')}`
      }
    });

    // Save to stage
    await db.pipelineStage.update({
      where: { id: ideaStage.id },
      data: {
        status: 'completed',
        outputData: JSON.stringify(ideaData),
        completedAt: new Date()
      }
    });

    console.log(`[Idea] Extracted ${ideaData.userStories.length} User Stories`);
    console.log(`[Idea] User Stories:`, ideaData.userStories.map(us => `Как ${us.role}, я хочу ${us.want}`).join(' | '));

    return NextResponse.json({
      success: true,
      data: ideaData,
      productType: productType,
      productTypeLabel: getProductTypeLabel(productType),
      userStoriesCount: ideaData.userStories.length
    });

  } catch (error) {
    console.error('Idea generation error:', error);

    const body = await request.clone().json().catch(() => ({}));
    if (body.sessionId) {
      const ideaStage = await db.pipelineStage.findFirst({
        where: { sessionId: body.sessionId, stageName: 'idea' }
      });
      if (ideaStage) {
        await db.pipelineStage.update({
          where: { id: ideaStage.id },
          data: {
            status: 'error',
            errorMessage: error instanceof Error ? error.message : 'Unknown error'
          }
        });
      }
    }

    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to process idea'
    }, { status: 500 });
  }
}
