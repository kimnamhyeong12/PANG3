# 앱과 웹 구독 권한 통합

서버가 계정별 Google Play 검증 결과를 저장하고 앱과 웹의 모든 업무 API에 같은 권한을 적용한다. SUBSCRIPTION_ACCESS_ENFORCED의 기본값은 true다. 운영 환경에서 false로 설정하면 접근 제한이 해제되므로 사용하지 않는다.

가입 후 7일 동안 개인 방문지 7곳과 보고서 7건을 계정 전체에서 합산한다. 삭제해도 한도를 복원하지 않으며 생성 실패 시 사용량 증가도 롤백된다. 그룹 기능은 구독 계정에 허용한다. 만료 후 인증, 계정 관리, 고객센터와 결제 확인은 계속 이용할 수 있다.

배포 전에 DB 소유자 권한으로 backend/src/main/resources/db/project_report_schema.sql의 구독 테이블과 registered_at 변경을 적용한다. 기존 계정은 해당 열 추가 시점부터 7일 체험 기간을 받는다. 배포 전에 기존 Google Play 구매자는 같은 계정으로 구매 복원을 수행할 수 있도록 결제 검증 서비스의 자격 증명을 준비한다. docker-compose.billing.yml은 접근 제한을 명시적으로 활성화한다.

구매 검증 및 복원은 /api/billing/play/verify를 통해 서버에 저장된다. 웹은 같은 계정의 /api/billing/play/status를 조회한다. Google Play 상태는 최대 5분 동안 캐시하며 이후 업무 요청 시 재검증한다. 검증 장애 시 제한된 접근을 허용하지 않는다. 실결제 및 운영 서버 배포 검증은 별도로 수행해야 한다.
