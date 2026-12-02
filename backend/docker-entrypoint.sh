#!/bin/sh
set -eu

# An explicitly empty .env value also masks SSM through Spring's relaxed lookup.
# Treat blank optional provider credentials as unconfigured. Required database
# settings and ${db.password} indirection are deliberately outside this list.
for name in KAKAO_REST_API_KEY KAKAO_JAVASCRIPT_KEY GEMINI_API_KEY S3_BUCKET_NAME \
    KOREA_HOLIDAY_API_KEY VWORLD_API_KEY SGIS_CONSUMER_KEY SGIS_CONSUMER_SECRET
do
    value=$(printenv "$name" 2>/dev/null || true)
    case "$value" in
        *[![:space:]]*) ;;
        *) unset "$name" ;;
    esac
done
unset value name

exec java -jar /app/app.jar "$@"
