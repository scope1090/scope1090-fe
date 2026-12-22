export function mockAgentAnswer(question, count, now) {
  const asksCount = /항공기.*(?:몇\s*대|대수|수량)|(?:몇\s*대|대수|수량).*항공기/.test(question)
  if (asksCount) {
    return {
      status: 'completed',
      answer: '모의 추적 데이터에는 항공기 ' + count + '대가 있습니다.',
      cached: false,
      claims: [{ field: 'aircraft_count', value: count, source_call_id: 'call_1' }],
      confidence_note: '이 수치는 개발용 모의 서버의 전체 항공기 목록 기준입니다.',
      facts_as_of_stream_ms: now,
      tool_calls: [{ call_id: 'call_1', tool: 'mock_count', status: 'ok' }],
      usage: { input_tokens: 0, output_tokens: 0 },
    }
  }
  return {
    status: 'unverified',
    answer: '',
    cached: false,
    claims: [],
    confidence_note: '모의 질의는 현재 추적 중인 항공기 대수만 확인할 수 있습니다.',
  }
}

export async function handleMockAgent(req, res, count, scenario, respond) {
  const failure = (status, code, message = code) =>
    respond(res, status, { error: { code, message } })
  if (req.method !== 'POST') return failure(405, 'METHOD_NOT_ALLOWED')
  req.setEncoding('utf8')
  let body = ''
  try {
    for await (const chunk of req) {
      body += chunk
      if (body.length > 8192) return failure(400, 'INVALID_PARAMETER')
    }
    const data = JSON.parse(body)
    const question = typeof data?.question === 'string' ? data.question.trim() : ''
    if (!question || question.length > 500) return failure(400, 'INVALID_PARAMETER')
    if (scenario === 'agent-rate-limit')
      return failure(429, 'RATE_LIMITED', 'too many agent requests')
    if (scenario === 'agent-daily-limit')
      return failure(429, 'RATE_LIMITED', 'daily agent request limit exceeded')
    if (scenario === 'agent-not-ready') return failure(503, 'NOT_READY')
    if (scenario === 'agent-timeout') {
      const timer = setTimeout(
        () => respond(res, 200, mockAgentAnswer(question, count, Date.now())),
        31_000,
      )
      res.once('close', () => clearTimeout(timer))
      return
    }
    return respond(res, 200, mockAgentAnswer(question, count, Date.now()))
  } catch {
    if (!res.destroyed) return failure(400, 'INVALID_PARAMETER')
  }
}
