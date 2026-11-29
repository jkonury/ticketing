#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."
source scripts/agent/test/gradle-lock.sh

if (($# == 0)); then
  set -- core core-batch payment payment-batch settlement settlement-batch realtime gateway fake-pg web
fi

for module in "$@"; do
  case "$module" in
    core|core-batch|payment|payment-batch|settlement|settlement-batch|realtime|gateway|fake-pg|web) ;;
    *)
      echo "지원하지 않는 이미지 모듈: $module" >&2
      exit 1
      ;;
  esac
done

for module in "$@"; do
  if [[ "$module" == web ]]; then
    docker buildx build --load -f docker/web.Dockerfile -t ticketing/web:local .
    continue
  fi

  gradle_lock_prepare
  "${GRADLE_PREFIX[@]}" ./gradlew ":${module}:bootJar"
  docker buildx build --load -f docker/jvm.Dockerfile --build-arg "MODULE=$module" \
    -t "ticketing/$module:local" .
done
