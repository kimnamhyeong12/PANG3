# 설계 문제 재현·회귀 검증 도구

저장소 루트에서 `python tools/design-verification/run.py`를 실행한다.

- 현재 `backend/src/main/java`를 전용 출력 디렉터리에 새로 컴파일한다.
- 로컬에 준비된 `backend/target/release-test-classpath.txt`의 테스트 의존성을 사용한다.
- 새 H2 메모리 DB에서 실제 Spring 서비스와 JPA Repository를 실행한다. 기존 서버·DB 연결과 운영 설정 상속은 사용하지 않는다.
- 동시성 후킹은 실제 조회 이후 실행 순서만 제어한다. 제품의 결과·조건·잠금 코드를 교체하지 않는다.
- 메일·푸시·AI 호출은 제외한다. 요청키 HTTP 계약은 MockMvc로 확인하며, 실제 PostgreSQL·기기 검증은 별도다.
- 결과·로그·실행 전후 제품 Java 소스 해시는 `output/design-verification/<실행ID>/`에 남는다.
- 현재 기본 실행은 `DesignRegression`이며 `REGRESSION_PASS`는 해당 시나리오의 기대 결과를 확인했다는 뜻이다.
- `HARNESS_ERROR`, `CONTROL_FAIL`, `REGRESSION_FAIL`이 있으면 실행기를 실패 처리한다.
- 수정 전 `REPRODUCED` 증거와 `UNTESTED`는 과거 출력 폴더에 보존한다. 종료 코드 0은 제품 전체의 안전성을 보증하지 않는다.

[수정 전 재현 결과](../../docs/architecture/REPRODUCTION_RESULTS.md)와 [수정 후 검증](../../docs/architecture/IMPLEMENTATION_2026_12_01.md)을 함께 읽는다.

클라이언트 요청키 검증: `node tools/design-verification/mutation-keys-test.mjs`.

기존 JUnit 검증: `python tools/design-verification/run_existing.py`. Maven 출력의 오래된 클래스 대신 제품·테스트 전체를 새로 컴파일하고 로컬 JUnit Launcher로 선택된 테스트를 실행한다. 특정 클래스는 전체 클래스명을 인수로 지정한다. 의존성은 로컬 Maven 캐시에 있어야 한다.

12~25번 후속: [변경·검증·미완료 운영 조건](../../docs/architecture/IMPLEMENTATION_12_25_2026_12_01.md). `--all`은 Git이 추적하는 기존 JUnit 전체를 실행한다. 신규 테스트는 클래스명으로 따로 지정하거나 커밋 후 전체 대상으로 실행한다. `--main`은 assertions를 켜고 독립 계약 테스트를 실행한다.

- 클라이언트·엑셀 제한: `node tools/design-verification/client-hardening-test.mjs`
- 브라우저: `node tools/design-verification/web-unsaved-test.cjs` (web build와 별도 playwright-core 설치 필요; CI에 명령 고정)
- Android·Compose·Action 설정: `python tools/design-verification/config_test.py` (Android release Manifest/JS bundle 생성 후)

26~31번 후속: [수정 결과·실기기 확인 순서](../../docs/architecture/IMPLEMENTATION_26_31_2026_12_01.md).

`python tools/design-verification/postgres_verify.py`는 로컬 Docker의 기존 `postgis/postgis:16-3.4` 이미지로 독립 임시 DB를 만들고, 현재 제품 Java를 새로 컴파일한다. 첫 실행과 재시작의 컬럼·인덱스·FK를 비교하고, 누락된 기존 컬럼의 업그레이드, 부분 UNIQUE의 중복 거절, 삭제 연쇄, 8개 작업자/40회 사진·기록·통합보고서 저장을 검사한다. DB URL·운영 자격은 받지 않고, 자신이 만든 컨테이너만 항상 제거한다. 실제 Kakao·AI·HTTP 부하는 제외하며 운영 성능 합격선은 부여하지 않는다. 읽기 전용 감사 SQL도 이 임시 DB에 실행한다.
