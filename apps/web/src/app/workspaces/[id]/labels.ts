/** 감사 기록의 일을 한국어로 */
export const ACTION: Record<string, string> = {
  "workspace.created": "워크스페이스를 만들었어요", "workspace.renamed": "이름을 바꿨어요", "member.invited": "멤버를 초대했어요", "member.joined": "멤버가 들어왔어요",
  "member.role": "역할을 바꿨어요", "member.removed": "멤버를 내보냈어요", "member.left": "멤버가 나갔어요", "owner.transferred": "소유권을 넘겼어요",
  "invite.canceled": "초대를 취소했어요", "server.added": "서버를 넣었어요", "server.removed": "서버를 뺐어요", "policy.updated": "보안 정책을 바꿨어요",
  "app.created": "서비스를 만들었어요", "app.updated": "서비스 설정을 바꿨어요", "app.deleted": "서비스를 지웠어요", "app.secret": "비밀 키를 새로 만들었어요", "app.user": "서비스 역할을 바꿨어요",
  "webhook.added": "기록 웹훅을 넣었어요", "webhook.removed": "기록 웹훅을 지웠어요", "member.signed_out": "멤버를 로그아웃시켰어요", "plan.changed": "요금제가 바뀌었어요",
  "zone.nameservers": "네임서버를 바꿨어요", "zone.locked": "도메인을 잠갔어요", "zone.unlocked": "도메인 잠금을 풀었어요", "zone.transfer_lock": "이전 잠금을 바꿨어요", "zone.transfer_code": "도메인 인증 코드를 요청했어요", "zone.dnssec": "DNSSEC 를 바꿨어요", "zone.dns_import": "DNS 파일을 넣었어요",
  "sso.updated": "SSO 설정을 바꿨어요", "sso.verified": "회사 도메인을 확인했어요", "sso.login": "SSO 로 로그인했어요", "zone.added": "도메인을 넣었어요",
  "saml.login": "SAML 로 로그인했어요", "sso.roles_updated": "SSO 역할 매핑을 바꿨어요", "member.joined_sso": "SSO 로 처음 들어왔어요", "member.role_synced": "회사 그룹에 맞춰 역할이 바뀌었어요",
  "scim.token_rotated": "SCIM 토큰을 만들었어요", "scim.disabled": "SCIM 을 껐어요", "scim.user_created": "SCIM 으로 직원이 들어왔어요", "scim.user_activated": "SCIM 으로 직원을 다시 켰어요",
  "scim.user_deactivated": "SCIM 으로 직원을 사용 중지했어요", "scim.user_deleted": "SCIM 으로 직원을 뺐어요", "plan.trial_started": "기업 기능 체험을 시작했어요", "plan.trial_ended": "기업 기능 체험이 끝났어요",
  "member.joined_domain": "회사 도메인으로 들어왔어요", "sso.auto_join": "회사 도메인 자동 가입을 바꿨어요", "token.created": "회사 API 토큰을 만들었어요", "token.revoked": "회사 API 토큰을 지웠어요",
  "server.power_api": "API 로 서버 전원을 바꿨어요", "server.deploy_api": "API 로 배포했어요", "server.console_api": "API 로 콘솔 명령을 보냈어요", "server.backup_api": "API 로 백업했어요",
};
