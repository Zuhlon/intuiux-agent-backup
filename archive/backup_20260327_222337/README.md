# IntuiUX Agent - Резервная копия

**Дата создания:** 2026-03-27
**Версия:** v4 с исправленным CJM агентом

## Содержимое архива

- `intuiux-agent_backup.tar.gz` - полный бэкап проекта

## Что включено

### Основные компоненты
- **Pipeline система** - 9 этапов генерации UX артефактов
- **CJM Agent v4** - исправленный агент Customer Journey Map
- **Idea Extractor v10.5** - извлечение User Stories из транскрипций
- **Competitor Analyzer** - анализ конкурентов с SWOT

### Файлы (ключевые)
- `src/app/page.tsx` - главный UI
- `src/lib/idea-extractor.ts` - извлечение идей
- `src/lib/cjm-builder.ts` - построение CJM
- `src/lib/cjm-handler.ts` - обработчик CJM запросов
- `src/app/api/chat/route.ts` - API чата

## Как восстановить

```bash
# 1. Создать новый проект
mkdir intuiux-agent-restored && cd intuiux-agent-restored

# 2. Распаковать архив
tar -xzf intuiux-agent_backup.tar.gz

# 3. Установить зависимости
bun install

# 4. Запустить
bun run dev
```

## Исправления в этой версии

### CJM Agent v4
- ✅ Убраны hardcoded User Stories
- ✅ Использует extractIdeaFromText() для извлечения данных
- ✅ Поддержка multi-role CJM
- ✅ Динамические этапы на основе реальных действий

### Idea Extractor v10.5
- ✅ Извлечение User Stories с ролями
- ✅ Определение отрасли (Telecom приоритет для B2B)
- ✅ Группировка по ролям

## Структура проекта

```
src/
├── app/
│   ├── api/
│   │   ├── chat/route.ts        # Главный API
│   │   ├── pipeline/            # Pipeline этапы
│   │   └── competitors-search/  # Поиск конкурентов
│   └── page.tsx                 # UI
├── lib/
│   ├── idea-extractor.ts        # Извлечение идей
│   ├── cjm-builder.ts           # CJM генератор
│   ├── cjm-handler.ts           # CJM обработчик
│   └── competitor-analyzer.ts   # Анализ конкурентов
└── components/
    └── ui/                      # shadcn/ui компоненты
```

## Переменные окружения

Создайте `.env` файл:
```
DATABASE_URL="file:./db/custom.db"
```

---
**Создано автоматически из сессии разработки**
