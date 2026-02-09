# course project

1) `docker compose up -d`
2) `npm install` (Запуск первый раз)
3) `copy .env.example .env`
4) `npm run initdb`
5) `npm run dev`

Резерное копирование
1) `docker ps`
2) Смотрим имя
3) `docker exec -t <db_container> pg_dump -U postgres -d bank_is > backup.sql`
где вместо <db_container>, пишем имя бд

Резервное восстановление
1) `docker exec -i <db_container> psql -U postgres -d bank_is < backup.sql`
