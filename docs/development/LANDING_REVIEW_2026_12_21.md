# 메인 페이지 수정

첫 화면 제목은 ‘현장 업무를 앱 하나에.’로, 설명은 ‘방문지 관리부터 길 안내, 현장 보고서 작성까지. 핀워크 하나로 가능해요.’로 변경했다. 시작하기와 화면 미리보기 버튼을 제거하고 상단 로그인·회원가입 진입만 유지했다.

사용 가이드에서 처음 시작하기 항목과 관련 상단 메뉴를 제거했다. 방문지 등록, 경로최적화, 현장 기록, 그룹·보고서의 네 항목만 표시한다. 화면을 별도로 재구성한 LandingGuideDemo는 삭제했다. 실제 MapPage, ExcelRegistration, PhotoRegistration, ReportsPage, ProjectsProgressEditPage, GroupsPage 등을 로컬 예제 데이터로 실행하고 해당 컴포넌트의 렌더링된 HTML과 CSS를 web/public/guide-ui에 내보낸다. 캡처 이미지를 사용하지 않는다. GuideScreen은 이 HTML을 읽기 전용 iframe으로 표시한다. 원본 컴포넌트의 컨트롤·아이콘·스타일을 유지하며 확대 버튼, 팝업, 강조 표시와 그 안내 문구는 없다.

가이드 파일 재생성은 로컬 Vite 서버를 실행한 후 web/scripts/capture-guide-assets.cjs로 수행한다. 이 스크립트의 요청은 예제 데이터로 처리되며 운영 API에 자료를 저장하지 않는다. 생성 문서에는 스크립트가 없고 CSP로 API 연결을 차단하고 서비스에서 사용하는 글꼴만 허용한다. iframe은 스크립트·폼·팝업을 허용하지 않으며 동일 출처 접근만 허용해 부모가 문서 높이를 측정한다. 표시 내용이 실제 프론트 변경과 달라지면 같은 스크립트로 다시 생성해야 한다.

보고서 샘플은 현재 compiled_report.py 생성 코드와 예제 자료로 갱신했다. 샘플 문서의 표 높이와 빈 문단을 정리해 한 페이지로 구성했다. 다운로드되는 HWPX와 같은 파일을 rhwp-python 0.8.1로 읽어 SVG 미리보기를 생성했다. reportSamplePreview.json은 원본의 SHA-256과 페이지 목록을 기록하며 다운로드와 미리보기의 원본 일치를 검증한다. 한컴 뷰어 자동 제어는 창 활성화 오류로 실패해 네이티브 뷰어와의 시각적 대조는 완료하지 못했다. SVG 결과는 별도로 확인했다.

미리보기 재생성은 rhwp-python==0.8.1 설치 후 web/scripts/build-hwpx-sample-preview.py로 실행한다. [rhwp-python](https://github.com/DanMeon/rhwp-python)은 MIT 라이선스다. 렌더러는 빌드용이며 사용자 브라우저에는 생성된 SVG만 제공한다.

고객지원 본문과 상단 고객지원 메뉴를 제거했다. 하단 고객센터 링크는 공개 도움말 페이지 /help로 연결한다. 문의하기는 기존 /support를 사용하고 로그인 후 기존 설정의 고객센터와 같은 문의 기능으로 연결된다.

landing-browser-test.cjs는 PC·태블릿·모바일 화면, 모든 가이드 단계, 실제 컴포넌트 HTML·스타일 및 아이콘 표시, 확대 기능과 부연 문구 제거, HWPX 다운로드 원본 일치, 도움말 탭과 문의 로그인 이동을 확인한다.
