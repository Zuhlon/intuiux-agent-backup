// ═══════════════════════════════════════════════════════════════════════════
// CJM Builder v3 - Динамическая генерация на основе User Stories
// Использует extractIdeaFromText для извлечения данных
// ═══════════════════════════════════════════════════════════════════════════

import { extractIdeaFromText } from './idea-extractor';

/**
 * Строит CJM из транскрипции встречи
 * v3: Использует extractIdeaFromText для извлечения User Stories
 */
export function extractUserStoriesFromTranscript(text: string): {
  productName: string;
  industry: string;
  roles: Array<{
    name: string;
    description: string;
    userStories: Array<{
      role: string;
      action: string;
      goal: string;
      source: string;
    }>;
  }>;
} {
  console.log('[CJM Builder v3] Извлечение User Stories через idea-extractor...');
  
  // Используем extractIdeaFromText для получения структурированных данных
  const extractedIdea = extractIdeaFromText(text);
  
  console.log('[CJM Builder v3] Извлечено:');
  console.log(`- Название: "${extractedIdea.name}"`);
  console.log(`- Отрасль: "${extractedIdea.industry}"`);
  console.log(`- User Stories: ${extractedIdea.userStories.length}`);
  
  // Группируем User Stories по ролям
  const roleMap = new Map<string, Array<{role: string; action: string; goal: string; source: string}>>();
  
  for (const us of extractedIdea.userStories) {
    const role = us.role || 'пользователь';
    if (!roleMap.has(role)) {
      roleMap.set(role, []);
    }
    roleMap.get(role)!.push({
      role: role,
      action: us.want,
      goal: us.benefit,
      source: us.source
    });
  }
  
  // Создаём массив ролей с User Stories
  const roles: Array<{
    name: string;
    description: string;
    userStories: Array<{role: string; action: string; goal: string; source: string}>;
  }> = [];
  
  // Описания ролей по умолчанию
  const roleDescriptions: Record<string, string> = {
    'администратор': 'Настройщик системы, управляет параметрами',
    'руководитель': 'Лицо принимающее решения, контролирует метрики',
    'менеджер продаж': 'Рядовой сотрудник, работает с клиентами',
    'оператор': 'Оператор колл-центра, обрабатывает заявки',
    'сотрудник': 'Сотрудник компании, выполняет задачи',
    'клиент': 'Конечный пользователь продукта',
    'пользователь': 'Пользователь системы'
  };
  
  roleMap.forEach((stories, roleName) => {
    roles.push({
      name: roleName,
      description: roleDescriptions[roleName] || `Пользователь с ролью "${roleName}"`,
      userStories: stories
    });
  });
  
  // Если ролей нет - создаём роль по умолчанию
  if (roles.length === 0 && extractedIdea.functions.length > 0) {
    roles.push({
      name: 'пользователь',
      description: 'Пользователь продукта',
      userStories: extractedIdea.functions.slice(0, 5).map((func, i) => ({
        role: 'пользователь',
        action: func,
        goal: extractedIdea.valueProposition || 'решить свою задачу',
        source: ''
      }))
    });
  }
  
  console.log(`[CJM Builder v3] Ролей: ${roles.length}, всего US: ${roles.reduce((sum, r) => sum + r.userStories.length, 0)}`);
  
  return {
    productName: extractedIdea.name || 'Продукт',
    industry: extractedIdea.industry || '',
    roles
  };
}

/**
 * Строит CJM из извлечённых данных
 */
export function buildCJMFromExtractedData(data: {
  productName: string;
  industry: string;
  roles: Array<{
    name: string;
    description: string;
    userStories: Array<{role: string; action: string; goal: string; source: string}>;
  }>;
}): string {

  const sections: string[] = [];

  sections.push(`# 🗺️ Customer Journey Map для "${data.productName}"`);
  sections.push('');
  sections.push('## 📊 Общая информация');
  sections.push('');
  sections.push(`**Продукт:** ${data.productName}`);
  sections.push(`**Отрасль:** ${data.industry || 'Не определена'}`);
  sections.push(`**Ролей обнаружено:** ${data.roles.length}`);
  sections.push(`**User Stories:** ${data.roles.reduce((sum, r) => sum + r.userStories.length, 0)}`);
  sections.push('');

  // Для каждой роли строим отдельный CJM
  for (const role of data.roles) {
    sections.push('---');
    sections.push('');
    sections.push(`## 🗺️ CJM для роли: **${role.name}**`);
    sections.push('');
    sections.push('### Персона');
    sections.push('');

    const personaName = getPersonaName(role.name);
    sections.push(`- **Имя:** ${personaName}`);
    sections.push(`- **Роль:** ${role.name}`);
    sections.push(`- **Описание:** ${role.description}`);
    
    const goals = [...new Set(role.userStories.map(s => s.goal))].filter(g => g);
    sections.push(`- **Цели:** ${goals.length > 0 ? goals.join(', ') : 'Решение своих задач'}`);
    sections.push('');

    // Mermaid диаграмма
    sections.push('```mermaid');
    sections.push('journey');
    sections.push(`    title ${personaName}: Путь клиента`);
    sections.push('');

    const stages = buildStagesForRole(role);
    for (const stage of stages) {
      sections.push(`    section ${stage.name}`);
      for (const action of stage.actions) {
        // Обрезаем действие до 45 символов и экранируем спецсимволы
        const cleanAction = action.substring(0, 45).replace(/:/g, ' -');
        sections.push(`      ${cleanAction}: ${stage.emotion}`);
      }
      if (stage.pain) {
        const cleanPain = stage.pain.substring(0, 35).replace(/:/g, ' -');
        sections.push(`      Боль: ${cleanPain}: 1`);
      }
      sections.push('');
    }

    sections.push('```');
    sections.push('');

    // Таблица этапов
    sections.push('### Этапы пути');
    sections.push('');
    sections.push('| Этап | Действие | Touchpoints | Эмоция | Боли |');
    sections.push('|------|----------|-------------|--------|------|');

    for (const stage of stages) {
      const action = stage.actions[0]?.substring(0, 35) || '-';
      const touchpoints = stage.touchpoints.join(', ').substring(0, 25);
      sections.push(`| ${stage.name} | ${action} | ${touchpoints} | ${stage.emotion}/5 | ${stage.pain || '-'} |`);
    }

    sections.push('');

    // User Stories для роли
    if (role.userStories.length > 0) {
      sections.push('### User Stories');
      sections.push('');
      role.userStories.forEach((us, i) => {
        sections.push(`**US-${i + 1}:** Как ${us.role}, я хочу ${us.action}, чтобы ${us.goal}.`);
        if (us.source) {
          sections.push(`> ${us.source}`);
        }
        sections.push('');
      });
    }
  }

  return sections.join('\n');
}

function getPersonaName(role: string): string {
  const names: Record<string, string> = {
    'администратор': 'Михаил, 38 лет',
    'руководитель': 'Дмитрий, 42 года',
    'менеджер продаж': 'Анна, 30 лет',
    'оператор': 'Игорь, 26 лет',
    'сотрудник': 'Алексей, 28 лет',
    'клиент': 'Мария, 35 лет',
    'пользователь': 'Александр, 34 года'
  };
  return names[role.toLowerCase()] || 'Александр, 34 года';
}

/**
 * Строит этапы CJM для конкретной роли на основе её User Stories
 */
function buildStagesForRole(role: {name: string; userStories: Array<{action: string; goal: string}>}): Array<{
  name: string;
  actions: string[];
  emotion: number;
  pain: string;
  touchpoints: string[];
}> {
  const actions = role.userStories.map(s => s.action);
  const goals = role.userStories.map(s => s.goal);
  
  // Определяем этапы на основе роли и её действий
  const roleLower = role.name.toLowerCase();
  
  // === АДМИНИСТРАТОР ===
  if (roleLower.includes('администратор') || roleLower.includes('настройщик')) {
    return [
      {
        name: 'Осознание',
        actions: ['Увидел уведомление о новых возможностях'],
        emotion: 3,
        pain: 'Не понимает ценности',
        touchpoints: ['Email', 'Баннер']
      },
      {
        name: 'Изучение',
        actions: ['Изучил документацию', 'Посмотрел демо'],
        emotion: 3,
        pain: 'Сложно разобраться',
        touchpoints: ['Документация', 'Демо']
      },
      {
        name: 'Настройка',
        actions: actions.slice(0, 2).length > 0 ? actions.slice(0, 2) : ['Настроил систему'],
        emotion: 4,
        pain: '',
        touchpoints: ['Админ-панель', 'Настройки']
      },
      {
        name: 'Приглашение',
        actions: ['Пригласил коллег'],
        emotion: 5,
        pain: '',
        touchpoints: ['Форма приглашения']
      },
      {
        name: 'Использование',
        actions: actions.slice(0, 2),
        emotion: 5,
        pain: '',
        touchpoints: ['Виджеты', 'Дашборд']
      }
    ];
  }
  
  // === РУКОВОДИТЕЛЬ ===
  if (roleLower.includes('руководитель') || roleLower.includes('ceo') || roleLower.includes('лпр') || roleLower.includes('роп')) {
    return [
      {
        name: 'Осознание',
        actions: ['Получил приглашение от администратора'],
        emotion: 2,
        pain: 'Скепсис к новой системе',
        touchpoints: ['Email', 'Telegram']
      },
      {
        name: 'Первый вход',
        actions: ['Авторизовался', 'Прошёл онбординг'],
        emotion: 3,
        pain: '',
        touchpoints: ['Форма входа', 'Онбординг']
      },
      {
        name: 'Настройка',
        actions: ['Настроил виджеты метрик'],
        emotion: 4,
        pain: '',
        touchpoints: ['Конфигуратор']
      },
      {
        name: 'Контроль',
        actions: actions.length > 0 ? [actions[0]] : ['Смотрит статистику'],
        emotion: 5,
        pain: '',
        touchpoints: ['Виджет метрик', 'Дашборд']
      },
      {
        name: 'Уведомления',
        actions: actions.length > 1 ? [actions[1]] : ['Получает уведомления'],
        emotion: 5,
        pain: '',
        touchpoints: ['Telegram', 'Push']
      }
    ];
  }
  
  // === МЕНЕДЖЕР ПРОДАЖ ===
  if (roleLower.includes('менеджер') || roleLower.includes('продаж')) {
    return [
      {
        name: 'Осознание',
        actions: ['Руководитель настроил виджеты'],
        emotion: 3,
        pain: 'Безразличие к новому',
        touchpoints: ['Уведомление']
      },
      {
        name: 'Использование',
        actions: actions.length > 0 ? [actions[0]] : ['Видит метрики'],
        emotion: 4,
        pain: '',
        touchpoints: ['Виджет']
      },
      {
        name: 'Развитие',
        actions: actions.length > 1 ? [actions[1]] : ['Получает рекомендации'],
        emotion: 4,
        pain: '',
        touchpoints: ['Рекомендации']
      },
      {
        name: 'Работа',
        actions: actions.length > 2 ? [actions[2]] : ['Работает в CRM'],
        emotion: 5,
        pain: '',
        touchpoints: ['CRM', 'Виджет']
      }
    ];
  }
  
  // === ОПЕРАТОР ===
  if (roleLower.includes('оператор') || roleLower.includes('колл-центр')) {
    return [
      {
        name: 'Осознание',
        actions: ['Получил доступ к системе'],
        emotion: 3,
        pain: 'Боязнь нового',
        touchpoints: ['Уведомление']
      },
      {
        name: 'Обучение',
        actions: ['Прошёл обучение'],
        emotion: 3,
        pain: '',
        touchpoints: ['Тренинг', 'Документация']
      },
      {
        name: 'Работа',
        actions: actions.length > 0 ? actions.slice(0, 2) : ['Обрабатывает звонки'],
        emotion: 4,
        pain: '',
        touchpoints: ['Телефон', 'Система']
      },
      {
        name: 'Результат',
        actions: ['Достиг целей'],
        emotion: 5,
        pain: '',
        touchpoints: ['Отчёты']
      }
    ];
  }
  
  // === КЛИЕНТ / ПОЛЬЗОВАТЕЛЬ (default) ===
  return [
    {
      name: 'Осознание',
      actions: ['Узнал о продукте'],
      emotion: 3,
      pain: '',
      touchpoints: ['Реклама', 'Сарафан']
    },
    {
      name: 'Интерес',
      actions: ['Изучил возможности'],
      emotion: 3,
      pain: 'Много вопросов',
      touchpoints: ['Сайт', 'Отзывы']
    },
    {
      name: 'Использование',
      actions: actions.slice(0, 2).length > 0 ? actions.slice(0, 2) : ['Начал использовать'],
      emotion: 4,
      pain: '',
      touchpoints: ['Интерфейс', 'Поддержка']
    },
    {
      name: 'Результат',
      actions: goals.length > 0 ? [goals[0]] : ['Получил ценность'],
      emotion: 5,
      pain: '',
      touchpoints: ['Продукт']
    }
  ];
}
