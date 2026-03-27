# Инструкция по загрузке резерва на GitHub

## Вариант 1: Создать новый репозиторий через веб

1. Откройте https://github.com/new
2. Создайте репозиторий `intuiux-agent-backup`
3. Затем выполните команды ниже:

```bash
cd /home/z/my-project

# Добавить remote (замените YOUR_USERNAME)
git remote add origin https://github.com/YOUR_USERNAME/intuiux-agent-backup.git

# Загрузить
git push -u origin master
```

## Вариант 2: Использовать Personal Access Token

1. Создайте токен: https://github.com/settings/tokens/new
   - Название: `intuiux-backup`
   - Scopes: `repo` (полный доступ)
   
2. Скопируйте токен и выполните:

```bash
cd /home/z/my-project

# Добавить remote с токеном
git remote add origin https://TOKEN@github.com/YOUR_USERNAME/intuiux-agent-backup.git

# Загрузить
git push -u origin master
```

## Вариант 3: Загрузить только архив

```bash
# Создать gist с архивом (нужен gh CLI)
gh gist create archive/backup_20260327_222337/intuiux-agent_backup.tar.gz

# Или через API
curl -X POST \
  -H "Authorization: token YOUR_GITHUB_TOKEN" \
  -H "Accept: application/vnd.github.v3+json" \
  https://api.github.com/gists \
  -d '{"files":{"intuiux-agent_backup.tar.gz":{"content":"BASE64_ENCODED_CONTENT"}}}'
```

## Содержимое архива

- **Размер:** 25MB
- **Файлы:** 
  - `intuiux-agent_backup.tar.gz` - полный бэкап
  - `README.md` - инструкция по восстановлению
  - `changed_files.txt` - список изменённых файлов
  - `changes.patch` - патч изменений

## Быстрое восстановление

```bash
mkdir intuiux-restored && cd intuiux-restored
tar -xzf intuiux-agent_backup.tar.gz
bun install
bun run dev
```

---
**Дата создания:** 2026-03-27 22:25
