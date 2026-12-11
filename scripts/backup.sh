#!/bin/sh
set -eu
umask 077
output=${1:?Укажите путь для нового файла .dump}
if [ -e "$output" ]; then
  echo 'Файл уже существует.' >&2
  exit 1
fi
temporary=$(mktemp "${output}.XXXXXX")
trap 'rm -f "$temporary"' EXIT
docker compose exec -T db pg_dump -U kultura -d kultura --format=custom > "$temporary"
docker compose exec -T db pg_restore --list < "$temporary" > /dev/null
ln "$temporary" "$output"
printf '%s\n' "$output"
