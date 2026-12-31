/** AI 가 하는 일을 화면에 보일 때 쓰는 쉬운 이름 */
export const AI_TOOL_LABELS: Record<string, string> = {
  plan_task: "순서 정하기", complete_task: "마무리", get_server_status: "서버 상태 보기", read_console: "콘솔 기록 보기", run_command: "서버에 명령 보내기",
  list_players: "플레이어 보기", whitelist: "들어올 수 있는 사람 바꾸기", moderate_player: "플레이어 내보내기 · 차단", whitelist_mode: "허락한 사람만 받기", set_op: "관리자 권한 바꾸기", join_link: "친구 신청 링크",
  search_plugins: "플러그인 찾기", install_plugin: "플러그인 설치", list_installed_plugins: "설치된 플러그인 보기", uninstall_plugin: "플러그인 지우기", list_plugin_versions: "플러그인 버전 보기", install_plugin_version: "플러그인 설치", install_modpack: "모드팩 설치", install_recommended: "추천 플러그인 설치", remove_recommended: "추천 플러그인 지우기", auto_setup: "기본 구성 설치", korean_patch: "한국어로 바꾸기", create_datapack: "새 기능 만들어 넣기",
  list_minecraft_versions: "마인크래프트 버전 보기", change_minecraft_version: "마인크래프트 버전 바꾸기", get_game_rules: "게임 규칙 보기", set_game_rule: "게임 규칙 바꾸기", get_server_property: "서버 설정 보기", set_server_property: "서버 설정 바꾸기", set_motd: "서버 소개 바꾸기", make_server_icon: "서버 그림 만들기", live_map: "실시간 지도 켜기 · 끄기", enable_bedrock: "휴대폰으로도 들어오게 하기", showcase: "서버 둘러보기에 올리기 · 내리기",
  list_files: "파일 목록 보기", read_file: "파일 읽기", write_file: "파일 저장", edit_file: "파일 고치기", delete_files: "파일 지우기", download_file: "파일 내려받기", make_folder: "폴더 만들기", move_file: "파일 옮기기", copy_file: "파일 복사", unzip: "압축 풀기",
  power: "서버 켜기 · 끄기", pause_server: "서버 멈추기 · 다시 열기", maintenance_mode: "점검 모드 켜기 · 끄기", restart_with_notice: "알리고 1분 뒤 다시 켜기 · 끄기", cancel_restart: "예약한 재시작 취소",
  create_backup: "백업 만들기", restore_backup: "백업으로 되돌리기", list_backups: "백업 목록 보기", delete_backup: "백업 지우기", auto_backup: "자동 백업 설정",
  get_startup: "시작 설정 보기", set_startup_variable: "시작 설정 바꾸기", set_docker_image: "실행 버전 바꾸기", list_schedules: "예약 작업 보기", create_schedule: "예약 작업 만들기", delete_schedule: "예약 작업 지우기", run_schedule: "예약 작업 지금 하기",
  rename_server: "서버 이름 바꾸기", set_auto_restart: "멈추면 다시 켜기 설정", status_page: "상태 페이지 열기 · 닫기",
  list_ports: "포트 보기", add_port: "포트 열기", close_port: "포트 닫기", list_addresses: "주소 보기", add_address: "주소 만들기", rename_address: "주소 바꾸기", remove_address: "주소 지우기", connect_own_domain: "내 도메인 연결", block_countries: "나라별 접속 막기 · 풀기", block_ip: "IP 막기 · 풀기",
  bot_status: "봇 상태 보기", check_code: "코드 살펴보기", auto_setup_code: "빠진 것 채우기", make_first_bot: "첫 봇 만들기", change_language: "봇 언어 바꾸기", list_env: "환경변수 보기", set_env: "환경변수 넣기", remove_env: "환경변수 지우기", deploy_from_github: "GitHub 코드 올리기", deploy_history: "코드 올린 기록 보기",
  list_my_servers: "내 서버 찾기", connect_my_database: "데이터베이스 연결", connect_to_my_server: "내 봇에 연결", list_databases: "데이터베이스 보기", create_database: "데이터베이스 만들기",
  db_info: "데이터베이스 상태 보기", db_prepare: "데이터베이스 준비", db_change_password: "비밀번호 새로 만들기", db_tables: "저장된 목록 보기", db_table: "저장된 내용 보기", db_query: "저장된 데이터 찾기 · 바꾸기", redis_keys: "저장된 이름 찾기", redis_read: "저장된 값 보기", redis_command: "저장된 값 바꾸기",
  open_screen: "화면 열기", offer_choices: "고르기",
};
