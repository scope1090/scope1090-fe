export const passwordMin = 10
export const passwordMaxBytes = 72
const hangulBytes = 3

export const passwordRuleText = `비밀번호는 ${passwordMin}자 이상, 영문·숫자·기호 기준 ${passwordMaxBytes}자 이하로 입력하세요. 한글은 최대 ${Math.floor(passwordMaxBytes / hangulBytes)}자입니다.`

export function passwordProblem(password: string) {
  if (password.length < passwordMin) return passwordRuleText
  if (new TextEncoder().encode(password).length > passwordMaxBytes) return passwordRuleText
  return ''
}
