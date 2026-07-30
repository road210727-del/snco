// Supabase 연결 정보
// 이 키는 브라우저에 공개되는 공개키(publishable key)입니다.
// 실제 데이터 보호는 데이터베이스의 RLS(행 수준 보안) 정책이 담당합니다.
window.APP_CONFIG = {
  supabaseUrl: "https://hjqywnsxpzgwiifzttip.supabase.co",
  supabaseKey: "sb_publishable_eerg4rGVbUG1RGKjBNotvA_3ciK5L7P",

  // 회원가입을 허용할 이메일 도메인 목록
  // 화면에서 미리 걸러주는 용도이며, 실제 차단은 데이터베이스에서 한 번 더 합니다.
  allowedDomains: ["snco.co.kr"],
};
