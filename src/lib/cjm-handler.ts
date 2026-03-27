// CJM Handler - v4
// Использует cjm-builder для генерации Customer Journey Map
// v4: Делегирует извлечение User Stories в idea-extractor через cjm-builder

import { extractUserStoriesFromTranscript, buildCJMFromExtractedData } from './cjm-builder';

/**
 * Обрабатывает запрос на генерацию CJM
 * @param sourceText - Исходный текст (транскрипция или сформированная идея)
 * @returns Markdown-форматированный CJM
 */
export function handleCJMRequest(sourceText: string): string {
  console.log('[CJM Handler v4] Processing request');
  console.log('[CJM Handler v4] sourceText length:', sourceText?.length || 0);

  if (!sourceText || sourceText.length < 50) {
    console.log('[CJM Handler v4] Текст слишком короткий');
    return generateEmptyCJM();
  }

  try {
    // Извлекаем данные через cjm-builder (который использует idea-extractor)
    const extractedData = extractUserStoriesFromTranscript(sourceText);
    
    console.log('[CJM Handler v4] Извлечено:');
    console.log(`- productName: "${extractedData.productName}"`);
    console.log(`- industry: "${extractedData.industry}"`);
    console.log(`- roles: ${extractedData.roles.length}`);
    console.log(`- total US: ${extractedData.roles.reduce((sum, r) => sum + r.userStories.length, 0)}`);

    // Проверяем наличие данных
    if (extractedData.roles.length === 0) {
      console.log('[CJM Handler v4] Роли не найдены');
      return generateEmptyCJM();
    }

    // Строим CJM
    const cjmResult = buildCJMFromExtractedData(extractedData);

    console.log('[CJM Handler v4] CJM построен успешно');
    return cjmResult;
    
  } catch (error) {
    console.error('[CJM Handler v4] Ошибка:', error);
    return generateErrorCJM(error);
  }
}

/**
 * Генерирует пустой CJM с подсказками
 */
function generateEmptyCJM(): string {
  return `# 🗺️ Customer Journey Map

## ⚠️ Недостаточно данных

Для построения качественного CJM необходимы:
- **User Stories** - кто и что хочет сделать
- **Роли пользователей** - администратор, руководитель, менеджер и т.д.
- **Действия** - конкретные шаги пользователей

### Рекомендации

Убедитесь, что в исходном тексте есть:
1. Описание целевой аудитории
2. Функциональные требования
3. Пользовательские сценарии

\`\`\`mermaid
journey
    title Путь клиента (недостаточно данных)
    section Осознание
      Появилась потребность: 3
    section Использование
      Использует продукт: 4
    section Результат
      Получил ценность: 5
\`\`\`
`;
}

/**
 * Генерирует CJM с сообщением об ошибке
 */
function generateErrorCJM(error: unknown): string {
  const errorMessage = error instanceof Error ? error.message : 'Неизвестная ошибка';
  
  return `# 🗺️ Customer Journey Map

## ❌ Ошибка при генерации

Произошла ошибка при обработке данных: ${errorMessage}

Пожалуйста, попробуйте ещё раз или обратитесь к поддержке.

\`\`\`mermaid
journey
    title Ошибка генерации
    section Попытка
      Обработка данных: 2
      Ошибка: 1
\`\`\`
`;
}
