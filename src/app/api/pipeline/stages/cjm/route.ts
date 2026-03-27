import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { LLM } from '@/lib/zai';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { sessionId, correction } = body;

    if (!sessionId) {
      return NextResponse.json({
        success: false,
        error: 'Missing sessionId'
      }, { status: 400 });
    }

    const ideaStage = await db.pipelineStage.findFirst({
      where: { sessionId, stageName: 'idea' }
    });
    const cjmStage = await db.pipelineStage.findFirst({
      where: { sessionId, stageName: 'cjm' }
    });

    if (!ideaStage?.outputData) {
      return NextResponse.json({
        success: false,
        error: 'Idea stage not completed'
      }, { status: 400 });
    }

    if (!cjmStage) {
      return NextResponse.json({
        success: false,
        error: 'CJM stage not found in pipeline'
      }, { status: 400 });
    }

    const ideaData = JSON.parse(ideaStage.outputData);

    await db.pipelineStage.update({
      where: { id: cjmStage.id },
      data: {
        status: 'processing',
        startedAt: new Date(),
        inputData: JSON.stringify({ ideaData, correction })
      }
    });

    const session = await db.pipelineSession.findUnique({
      where: { id: sessionId }
    });
    const productType = session?.productType || 'b2b';

    // ═══════════════════════════════════════════════════════════════════════════
    // ИЗВЛЕЧЕНИЕ ДАННЫХ ИЗ ИДЕИ
    // ═══════════════════════════════════════════════════════════════════════════

    const productName = ideaData.title || ideaData.name || 'Продукт';
    const targetAudience = ideaData.targetAudience || ideaData.userTypes || '';
    const industry = ideaData.industry || '';
    const description = ideaData.description || '';
    const keyValue = ideaData.keyValue || ideaData.valueProposition || '';
    const risks = ideaData.risks || [];
    const hypotheses = ideaData.hypotheses || [];
    const jtbd = ideaData.jtbd || [];
    const functions = ideaData.functions || ideaData.keyFeatures || [];

    console.log(`[CJM] Building CJM for: "${productName}" (${productType})`);

    // ═══════════════════════════════════════════════════════════════════════════
    // USER STORIES - ОСНОВА CJM!
    // ═══════════════════════════════════════════════════════════════════════════

    const userStories = ideaData.userStories || [];
    console.log(`[CJM] User Stories found: ${userStories.length}`);

    // ═══════════════════════════════════════════════════════════════════════════
    // ГРУППИРУЕМ USER STORIES ПО РОЛЯМ
    // ═══════════════════════════════════════════════════════════════════════════

    const rolesMap = new Map<string, Array<{role: string, action?: string, want?: string, goal?: string, benefit?: string}>>();

    userStories.forEach((us: any) => {
      const role = us.role || 'Пользователь';
      if (!rolesMap.has(role)) {
        rolesMap.set(role, []);
      }
      rolesMap.get(role)!.push({
        role: us.role,
        action: us.action || us.want,
        want: us.want,
        goal: us.goal || us.benefit,
        benefit: us.benefit
      });
    });

    const roles = Array.from(rolesMap.keys());
    console.log(`[CJM] Roles found: ${roles.join(', ')}`);

    // ═══════════════════════════════════════════════════════════════════════════
    // СТРОИМ CJM ДЛЯ КАЖДОЙ РОЛИ
    // ═══════════════════════════════════════════════════════════════════════════

    let cjmData: any;

    if (roles.length === 0) {
      // Fallback - если нет User Stories, строим один общий CJM
      console.log('[CJM] No User Stories, building generic CJM');
      cjmData = buildGenericCJM(ideaData, productType, productName);
    } else if (roles.length === 1) {
      // Одна роль - один CJM
      console.log(`[CJM] Building single CJM for role: ${roles[0]}`);
      cjmData = buildCJMForRole(
        roles[0],
        rolesMap.get(roles[0])!,
        ideaData,
        productType,
        productName
      );
    } else {
      // Несколько ролей - строим MULTI-CJM
      console.log(`[CJM] Building Multi-CJM for ${roles.length} roles`);
      cjmData = buildMultiCJM(
        roles,
        rolesMap,
        ideaData,
        productType,
        productName
      );
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // ОБОГАЩЕНИЕ LLM
    // ═══════════════════════════════════════════════════════════════════════════

    let finalData = cjmData;

    try {
      const llm = new LLM();

      const enrichPrompt = `Ты senior UX researcher. Обогати Customer Journey Map деталями.

ПРОДУКТ: "${productName}" (${industry})
ТИП: ${productType}

ТЕКУЩАЯ CJM:
${JSON.stringify(cjmData, null, 2)}

USER STORIES:
${userStories.map((us: any, i: number) => `US-${i + 1}: Как ${us.role}, я хочу ${us.action || us.want}, чтобы ${us.goal || us.benefit}`).join('\n')}

ЗАДАЧА:
1. Добавь конкретные эмоции для каждого этапа (радость, разочарование, удовлетворение)
2. Уточни touchpoints на основе контекста продукта
3. Убедись что painPoints и opportunities связаны с User Stories

ВАЖНО:
- Сохраняй структуру!
- Не используй шаблоны типа "Минимальные боли", "Продукт", "Основная функция"!
- Все данные должны быть из контекста!

Ответь ТОЛЬКО валидным JSON.`;

      const response = await llm.chat({
        messages: [{ role: 'user', content: enrichPrompt }],
        temperature: 0.3
      });

      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const llmData = JSON.parse(jsonMatch[0]);
        if (llmData.journeys || llmData.journeyStages) {
          finalData = llmData;
        }
      }
    } catch (llmError) {
      console.log('[CJM] LLM enrichment failed, using base data');
    }

    const mermaidCode = generateCJMMermaid(finalData);

    await db.pipelineStage.update({
      where: { id: cjmStage.id },
      data: {
        status: 'completed',
        outputData: JSON.stringify(finalData),
        mermaidCode: mermaidCode,
        completedAt: new Date()
      }
    });

    console.log(`[CJM] CJM built successfully`);

    return NextResponse.json({
      success: true,
      data: finalData,
      mermaidCode: mermaidCode
    });

  } catch (error) {
    console.error('CJM generation error:', error);

    const body = await request.clone().json().catch(() => ({}));
    if (body.sessionId) {
      const cjmStage = await db.pipelineStage.findFirst({
        where: { sessionId: body.sessionId, stageName: 'cjm' }
      });
      if (cjmStage) {
        await db.pipelineStage.update({
          where: { id: cjmStage.id },
          data: {
            status: 'error',
            errorMessage: error instanceof Error ? error.message : 'Unknown error'
          }
        });
      }
    }

    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create CJM'
    }, { status: 500 });
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// MULTI-CJM: Строим отдельный CJM для каждой роли
// ═══════════════════════════════════════════════════════════════════════════

function buildMultiCJM(
  roles: string[],
  rolesMap: Map<string, any[]>,
  ideaData: any,
  productType: string,
  productName: string
): any {
  const journeys: any[] = [];

  roles.forEach((role, index) => {
    const roleStories = rolesMap.get(role) || [];
    const journey = buildCJMForRole(role, roleStories, ideaData, productType, productName);
    journeys.push({
      roleName: role,
      ...journey
    });
  });

  return {
    type: 'multi-role',
    productName,
    productType,
    journeys,
    keyInsights: buildKeyInsightsFromRoles(roles, rolesMap, productName),
    recommendations: buildRecommendationsFromRoles(roles, rolesMap, productName)
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// CJM ДЛЯ ОДНОЙ РОЛИ
// ═══════════════════════════════════════════════════════════════════════════

function buildCJMForRole(
  role: string,
  stories: Array<{role: string, action?: string, want?: string, goal?: string, benefit?: string}>,
  ideaData: any,
  productType: string,
  productName: string
): any {
  const risks = ideaData.risks || [];
  const hypotheses = ideaData.hypotheses || [];
  const functions = ideaData.functions || ideaData.keyFeatures || [];

  // Персона
  const persona = buildPersonaFromRole(role, stories, ideaData, productName);

  // Этапы
  const journeyStages = buildStagesForRole(role, stories, ideaData, productType, productName);

  // Инсайты
  const keyInsights = buildInsightsForRole(role, stories, productName);

  // Рекомендации
  const recommendations = buildRecommendationsForRole(role, stories, risks, productName);

  return {
    type: 'single-role',
    productName,
    productType,
    persona,
    journeyStages,
    keyInsights,
    recommendations,
    _source: {
      role,
      userStoriesCount: stories.length
    }
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// ПЕРСОНА ИЗ РОЛИ
// ═══════════════════════════════════════════════════════════════════════════

function buildPersonaFromRole(
  role: string,
  stories: Array<{action?: string, want?: string, goal?: string, benefit?: string}>,
  ideaData: any,
  productName: string
): any {
  const keyValue = ideaData.keyValue || ideaData.valueProposition || '';
  const risks = ideaData.risks || [];

  // Цели из User Stories
  const goals = stories
    .map(s => s.goal || s.benefit)
    .filter(Boolean)
    .slice(0, 4);

  if (goals.length === 0 && keyValue) {
    goals.push(keyValue);
  }

  // Frustrations из рисков
  const frustrations = risks.slice(0, 3);

  // Мотивации
  const motivations = goals.slice(0, 3);

  // Имя персоны
  const personaName = generatePersonaName(role);

  return {
    name: `${personaName}, ${role}`,
    role: role,
    demographics: `Роль в системе: ${role}`,
    goals: goals.length > 0 ? goals : [`Эффективно использовать ${productName}`],
    frustrations: frustrations.length > 0 ? frustrations : [`Сложности при работе с ${productName}`],
    motivations: motivations.length > 0 ? motivations : ['Повышение эффективности']
  };
}

function generatePersonaName(role: string): string {
  const roleToName: Record<string, string> = {
    'администратор': 'Алексей, 35 лет',
    'администратора': 'Алексей, 35 лет',
    'администратор атс': 'Михаил, 38 лет',
    'руководитель': 'Дмитрий, 42 года',
    'руководителя': 'Дмитрий, 42 года',
    'менеджер': 'Марина, 28 лет',
    'менеджера': 'Марина, 28 лет',
    'менеджер продаж': 'Анна, 30 лет',
    'менеджера продаж': 'Анна, 30 лет',
    'оператор': 'Игорь, 26 лет',
    'оператора': 'Игорь, 26 лет',
    'сотрудник': 'Ольга, 29 лет',
    'сотрудника': 'Ольга, 29 лет',
    'ceo': 'Андрей, 45 лет',
    'роп': 'Елена, 38 лет',
    'клиент': 'Сергей, 34 года',
    'клиента': 'Сергей, 34 года'
  };

  const lowerRole = role.toLowerCase();

  for (const [key, name] of Object.entries(roleToName)) {
    if (lowerRole.includes(key)) {
      return name;
    }
  }

  return 'Александр, 34 года';
}

// ═══════════════════════════════════════════════════════════════════════════
// ЭТАПЫ CJM ДЛЯ РОЛИ
// ═══════════════════════════════════════════════════════════════════════════

function buildStagesForRole(
  role: string,
  stories: Array<{action?: string, want?: string, goal?: string, benefit?: string}>,
  ideaData: any,
  productType: string,
  productName: string
): any[] {
  const functions = ideaData.functions || ideaData.keyFeatures || [];
  const risks = ideaData.risks || [];
  const hypotheses = ideaData.hypotheses || [];

  // Этапы по типу продукта
  const stageTemplates: Record<string, string[]> = {
    crm: ['Осознание потребности', 'Первый вход', 'Онбординг', 'Настройка', 'Использование', 'Результат'],
    ats: ['Осознание потребности', 'Первый вход', 'Ознакомление', 'Настройка', 'Использование', 'Результат'],
    b2b: ['Осознание проблемы', 'Поиск решения', 'Демо', 'Внедрение', 'Использование', 'Поддержка'],
    telecom: ['Осознание потребности', 'Первый вход', 'Ознакомление', 'Настройка', 'Использование', 'Результат'],
    saas: ['Осознание потребности', 'Триал', 'Онбординг', 'Использование', 'Результат'],
    default: ['Осознание', 'Первый вход', 'Ознакомление', 'Использование', 'Результат', 'Лояльность']
  };

  const stages = stageTemplates[productType] || stageTemplates.default;

  // Действия из User Stories
  const userActions = stories.map(s => s.action || s.want).filter(Boolean);

  // Touchpoints из функций
  const touchpoints = buildTouchpointsFromFunctions(functions, productName);

  // Pain Points из рисков
  const painPoints = risks.slice(0, 3);

  // Opportunities из гипотез
  const opportunities = hypotheses
    .filter((h: any) => h.type === 'Решение' || h.type === 'Ценность')
    .map((h: any) => h.hypothesis || h.text || '')
    .filter(Boolean);

  const result: any[] = [];

  for (let i = 0; i < stages.length; i++) {
    const stageName = stages[i];

    // Распределяем User Actions по этапам
    const stageUserActions = assignActionsToStageByRole(
      stageName,
      i,
      stages.length,
      userActions,
      role
    );

    // Touchpoints для этапа
    const stageTouchpoints = assignTouchpointsToStage(stageName, touchpoints, role);

    // Боли для этапа
    const stagePainPoints = assignPainPointsToStageByRole(stageName, i, painPoints, role);

    // Эмоция
    const emotionScore = calculateEmotionScore(i, stages.length);
    const emotion = getEmotionForScore(emotionScore);

    // Каналы
    const channels = buildChannelsForStageByRole(stageName, productType, role);

    result.push({
      name: stageName,
      order: i + 1,
      description: buildStageDescriptionForRole(stageName, productName, role, stageUserActions),
      touchpoints: stageTouchpoints,
      userActions: stageUserActions,
      emotions: [emotion],
      emotionScore,
      painPoints: stagePainPoints,
      opportunities: opportunities.length > 0 ? opportunities.slice(0, 2) : [`Улучшить опыт на этапе "${stageName}" для ${role}`],
      channels
    });
  }

  return result;
}

// ═══════════════════════════════════════════════════════════════════════════
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// ═══════════════════════════════════════════════════════════════════════════

function buildTouchpointsFromFunctions(functions: string[], productName: string): string[] {
  const touchpoints: string[] = [];

  for (const func of functions) {
    const lower = func.toLowerCase();

    if (lower.includes('crm') || lower.includes('сиэрэм')) {
      touchpoints.push('CRM-система');
    }
    if (lower.includes('атс') || lower.includes('телефон')) {
      touchpoints.push('АТС / Телефония');
    }
    if (lower.includes('виджет') || lower.includes('дашборд')) {
      touchpoints.push('Витрина виджетов');
    }
    if (lower.includes('запис')) {
      touchpoints.push('Запись разговоров');
    }
    if (lower.includes('уведомлен')) {
      touchpoints.push('Уведомления (Telegram/Email)');
    }
    if (lower.includes('интеграц')) {
      touchpoints.push('Модуль интеграции');
    }
    if (lower.includes('вкс') || lower.includes('видеоконференц')) {
      touchpoints.push('ВКС / Видеоконференции');
    }
  }

  if (touchpoints.length === 0) {
    touchpoints.push(`Интерфейс ${productName}`);
  }

  return [...new Set(touchpoints)];
}

function assignActionsToStageByRole(
  stageName: string,
  stageIndex: number,
  totalStages: number,
  userActions: string[],
  role: string
): string[] {
  const lower = stageName.toLowerCase();
  const result: string[] = [];

  // Использование - ключевой этап с User Actions
  if (lower.includes('использован') || lower.includes('работ') || lower.includes('результат')) {
    result.push(...userActions.slice(0, 4));
  }

  // Настройка
  if (lower.includes('настройк') || lower.includes('внедрен')) {
    result.push(`Настроить виджеты для ${role}`);
    if (userActions.length > 0) {
      result.push(`Настроить: ${userActions[0]}`);
    }
  }

  // Первый вход
  if (lower.includes('первый') || lower.includes('вход') || lower.includes('онбординг')) {
    result.push(`Авторизоваться в системе`);
    result.push(`Пройти онбординг`);
  }

  return result.slice(0, 4);
}

function assignTouchpointsToStage(stageName: string, touchpoints: string[], role: string): string[] {
  const lower = stageName.toLowerCase();

  if (lower.includes('осознани') || lower.includes('поиск')) {
    return ['Email-рассылка', 'Баннер в ЛК', 'Рекомендация коллеги'];
  }

  if (lower.includes('первый') || lower.includes('вход') || lower.includes('демо')) {
    return ['Посадочная страница', 'Форма регистрации', 'Онбординг-тур'];
  }

  return touchpoints.slice(0, 3);
}

function assignPainPointsToStageByRole(
  stageName: string,
  stageIndex: number,
  painPoints: string[],
  role: string
): string[] {
  const lower = stageName.toLowerCase();

  if (lower.includes('осознани') || lower.includes('первый')) {
    return [`Не понимает ценности для ${role}`, 'Страх нового инструмента'];
  }

  if (lower.includes('настройк') || lower.includes('внедрен')) {
    return painPoints.length > 0 ? painPoints.slice(0, 2) : ['Сложность настройки'];
  }

  return [];
}

function buildChannelsForStageByRole(stageName: string, productType: string, role: string): string[] {
  const lower = stageName.toLowerCase();

  if (lower.includes('осознани') || lower.includes('поиск')) {
    return ['Email', 'Внутренний кабинет', 'Коллеги'];
  }

  if (lower.includes('использован') || lower.includes('результат')) {
    return ['Веб-интерфейс', 'Мобильное приложение', 'Telegram-уведомления'];
  }

  return ['Веб-интерфейс', 'Личный кабинет'];
}

function calculateEmotionScore(stageIndex: number, totalStages: number): number {
  if (stageIndex === 0) return 2;
  if (stageIndex === 1) return 3;
  if (stageIndex >= totalStages - 2) return 5;
  if (stageIndex >= totalStages - 4) return 4;
  return 3;
}

function getEmotionForScore(score: number): string {
  const emotions: Record<number, string> = {
    1: 'Разочарование',
    2: 'Тревога',
    3: 'Нейтрально',
    4: 'Удовлетворение',
    5: 'Радость'
  };
  return emotions[score] || 'Нейтрально';
}

function buildStageDescriptionForRole(stageName: string, productName: string, role: string, actions: string[]): string {
  const descriptions: Record<string, string> = {
    'Осознание': `${role} узнаёт о ${productName} и понимает потенциальную ценность`,
    'Осознание потребности': `${role} осознаёт потребность в решении, которое может предоставить ${productName}`,
    'Осознание проблемы': `${role} сталкивается с проблемой, которую решает ${productName}`,
    'Поиск решения': `${role} ищет подходящее решение на рынке`,
    'Первый вход': `${role} впервые авторизуется в ${productName}`,
    'Демо': `${role} знакомится с демонстрацией ${productName}`,
    'Ознакомление': `${role} изучает возможности ${productName}`,
    'Онбординг': `${role} проходит обучение работе с ${productName}`,
    'Настройка': `${role} настраивает ${productName} под свои задачи: ${actions.slice(0, 2).join(', ') || 'основные параметры'}`,
    'Внедрение': `${role} внедряет ${productName} в рабочие процессы`,
    'Использование': `${role} активно использует ${productName}: ${actions.slice(0, 2).join(', ') || 'основные функции'}`,
    'Результат': `${role} получает ценность от использования ${productName}`,
    'Поддержка': `${role} получает поддержку и развивает использование`,
    'Лояльность': `${role} доволен результатом и рекомендует ${productName}`
  };

  return descriptions[stageName] || `Этап "${stageName}" для ${role} в работе с ${productName}`;
}

function buildInsightsForRole(role: string, stories: any[], productName: string): string[] {
  const insights: string[] = [];

  if (stories.length > 0) {
    const mainGoal = stories[0]?.goal || stories[0]?.benefit;
    if (mainGoal) {
      insights.push(`Для ${role} ключевая цель: ${mainGoal}`);
    }

    const actions = stories.map(s => s.action || s.want).filter(Boolean);
    if (actions.length > 0) {
      insights.push(`Основные действия ${role}: ${actions.slice(0, 3).join(', ')}`);
    }
  }

  if (insights.length === 0) {
    insights.push(`Необходимо больше данных о ${role} для формирования инсайтов`);
  }

  return insights;
}

function buildRecommendationsForRole(role: string, stories: any[], risks: string[], productName: string): string[] {
  const recommendations: string[] = [];

  if (risks.length > 0) {
    recommendations.push(`Для ${role}: минимизировать риск "${risks[0]}"`);
  }

  if (stories.length > 0) {
    const action = stories[0]?.action || stories[0]?.want;
    if (action) {
      recommendations.push(`Оптимизировать процесс: "${action}" для ${role}`);
    }
  }

  if (recommendations.length === 0) {
    recommendations.push(`Провести интервью с ${role} для выявления потребностей`);
  }

  return recommendations;
}

function buildKeyInsightsFromRoles(roles: string[], rolesMap: Map<string, any[]>, productName: string): string[] {
  const insights: string[] = [];

  insights.push(`Продукт ${productName} должен закрывать потребности ${roles.length} ролей: ${roles.join(', ')}`);

  roles.forEach(role => {
    const stories = rolesMap.get(role) || [];
    if (stories.length > 0) {
      const mainGoal = stories[0]?.goal || stories[0]?.benefit;
      if (mainGoal) {
        insights.push(`Для ${role}: ${mainGoal}`);
      }
    }
  });

  return insights;
}

function buildRecommendationsFromRoles(roles: string[], rolesMap: Map<string, any[]>, productName: string): string[] {
  const recommendations: string[] = [];

  recommendations.push(`Разработать отдельный онбординг для каждой роли: ${roles.join(', ')}`);

  roles.forEach(role => {
    recommendations.push(`Для ${role}: создать персонализированные виджеты и touchpoints`);
  });

  return recommendations;
}

// ═══════════════════════════════════════════════════════════════════════════
// GENERIC CJM (fallback)
// ═══════════════════════════════════════════════════════════════════════════

function buildGenericCJM(ideaData: any, productType: string, productName: string): any {
  const targetAudience = ideaData.targetAudience || ideaData.userTypes || 'Пользователь';
  const keyValue = ideaData.keyValue || ideaData.valueProposition || '';
  const functions = ideaData.functions || ideaData.keyFeatures || [];
  const risks = ideaData.risks || [];

  const persona = {
    name: `Александр, 34 года, ${targetAudience}`,
    role: targetAudience,
    demographics: `Целевая аудитория: ${targetAudience}`,
    goals: keyValue ? [keyValue] : [`Эффективно использовать ${productName}`],
    frustrations: risks.length > 0 ? risks.slice(0, 3) : [`Сложности при работе с ${productName}`],
    motivations: keyValue ? [keyValue] : ['Повышение эффективности']
  };

  const stages = ['Осознание', 'Первый вход', 'Ознакомление', 'Использование', 'Результат'];
  const journeyStages = stages.map((stage, i) => ({
    name: stage,
    order: i + 1,
    description: buildStageDescriptionForRole(stage, productName, targetAudience, functions),
    touchpoints: [`Интерфейс ${productName}`],
    userActions: functions.slice(0, 3),
    emotions: [getEmotionForScore(calculateEmotionScore(i, stages.length))],
    emotionScore: calculateEmotionScore(i, stages.length),
    painPoints: risks.slice(0, 2),
    opportunities: [`Улучшить этап "${stage}"`],
    channels: ['Веб-интерфейс']
  }));

  return {
    type: 'generic',
    productName,
    productType,
    persona,
    journeyStages,
    keyInsights: [`Необходимо больше данных для построения полноценного CJM`],
    recommendations: [`Провести интервью с пользователями для выявления User Stories`]
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// MERMAID
// ═══════════════════════════════════════════════════════════════════════════

function generateCJMMermaid(cjmData: any): string {
  const lines: string[] = [];

  lines.push('```mermaid');
  lines.push('journey');

  // Заголовок
  if (cjmData.type === 'multi-role' && cjmData.journeys) {
    lines.push(`    title ${cjmData.productName}: Multi-Role CJM`);
    lines.push('');

    cjmData.journeys.forEach((journey: any) => {
      const stages = journey.journeyStages || [];
      stages.forEach((stage: any, index: number) => {
        lines.push(`    section ${journey.roleName}: ${stage.name}`);
        const actions = stage.userActions || [];
        actions.slice(0, 2).forEach((action: string) => {
          lines.push(`      ${escapeMermaidText(action)}: ${stage.emotionScore || 3}`);
        });
        if (stage.painPoints?.length > 0) {
          lines.push(`      Боль: ${escapeMermaidText(stage.painPoints[0])}: 1`);
        }
        lines.push('');
      });
    });
  } else {
    const personaName = cjmData.persona?.name || 'Пользователь';
    lines.push(`    title ${personaName}: Путь клиента`);
    lines.push('');

    const stages = cjmData.journeyStages || [];
    stages.forEach((stage: any, index: number) => {
      lines.push(`    section ${stage.name}`);
      const actions = stage.userActions || [];
      actions.slice(0, 3).forEach((action: string) => {
        lines.push(`      ${escapeMermaidText(action)}: ${stage.emotionScore || 3}`);
      });
      if (stage.painPoints?.length > 0) {
        lines.push(`      Боль: ${escapeMermaidText(stage.painPoints[0])}: 1`);
      }
      lines.push('');
    });
  }

  lines.push('```');
  return lines.join('\n');
}

function escapeMermaidText(text: string): string {
  if (!text) return '';
  return text
    .replace(/:/g, ' -')
    .replace(/\n/g, ' ')
    .substring(0, 50);
}
