const TOKEN_PATTERN = /\s*(?:(\d+(?:\.\d*)?|\.\d+)(?:([eE][+-]?\d+))?|([A-Za-z]+|π)|(.))/y

function tokenize(source) {
  const tokens = []
  let index = 0
  while (index < source.length) {
    TOKEN_PATTERN.lastIndex = index
    const match = TOKEN_PATTERN.exec(source)
    if (!match) throw new Error('Invalid expression')
    index = TOKEN_PATTERN.lastIndex
    if (match[1] !== undefined) {
      tokens.push({ type: 'number', value: Number(`${match[1]}${match[2] || ''}`) })
    } else if (match[3] !== undefined) {
      tokens.push({ type: 'name', value: match[3] })
    } else if ('+-*/^()%!'.includes(match[4])) {
      tokens.push({ type: match[4], value: match[4] })
    } else {
      throw new Error('Invalid expression')
    }
  }
  return tokens
}

export function evaluateExpression(source, angleMode = 'DEG') {
  const tokens = tokenize(source)
  let cursor = 0
  const peek = () => tokens[cursor]
  const take = () => tokens[cursor++]
  const requireToken = (type) => {
    if (peek()?.type !== type) throw new Error('Invalid expression')
    return take()
  }

  function parseExpression() {
    let value = parseTerm()
    while (peek()?.type === '+' || peek()?.type === '-') {
      const operator = take().type
      const right = parseTerm()
      value = operator === '+' ? value + right : value - right
    }
    return value
  }

  function startsValue(token) {
    return token && (token.type === 'number' || token.type === 'name' || token.type === '(')
  }

  function parseTerm() {
    let value = parseUnary()
    while (true) {
      if (peek()?.type === '*' || peek()?.type === '/') {
        const operator = take().type
        const right = parseUnary()
        if (operator === '/' && right === 0) throw new Error('Invalid expression')
        value = operator === '*' ? value * right : value / right
      } else if (startsValue(peek())) {
        value *= parseUnary()
      } else {
        return value
      }
    }
  }

  function parseUnary() {
    if (peek()?.type === '+') {
      take()
      return parseUnary()
    }
    if (peek()?.type === '-') {
      take()
      return -parseUnary()
    }
    return parsePower()
  }

  function parsePower() {
    let value = parsePostfix()
    if (peek()?.type === '^') {
      take()
      value = value ** parseUnary()
    }
    return value
  }

  function parsePostfix() {
    let value = parsePrimary()
    while (peek()?.type === '%' || peek()?.type === '!') {
      const operator = take().type
      if (operator === '%') value /= 100
      else {
        if (value < 0 || !Number.isInteger(value) || value > 170) throw new Error('Invalid expression')
        let product = 1
        for (let factor = 2; factor <= value; factor += 1) product *= factor
        value = product
      }
    }
    return value
  }

  function parsePrimary() {
    const token = take()
    if (!token) throw new Error('Invalid expression')
    if (token.type === 'number') return token.value
    if (token.type === '(') {
      const value = parseExpression()
      requireToken(')')
      return value
    }
    if (token.type !== 'name') throw new Error('Invalid expression')

    const name = token.value.toLowerCase()
    if (name === 'pi' || name === 'π') return Math.PI
    if (name === 'e') return Math.E

    requireToken('(')
    const argument = parseExpression()
    requireToken(')')
    const toRadians = angleMode === 'DEG' ? (number) => (number * Math.PI) / 180 : (number) => number
    const fromRadians = angleMode === 'DEG' ? (number) => (number * 180) / Math.PI : (number) => number
    const functions = {
      sin: () => Math.sin(toRadians(argument)),
      cos: () => Math.cos(toRadians(argument)),
      tan: () => Math.tan(toRadians(argument)),
      asin: () => fromRadians(Math.asin(argument)),
      acos: () => fromRadians(Math.acos(argument)),
      atan: () => fromRadians(Math.atan(argument)),
      sqrt: () => Math.sqrt(argument),
      log: () => Math.log10(argument),
      ln: () => Math.log(argument),
    }
    if (!functions[name]) throw new Error('Invalid expression')
    return functions[name]()
  }

  if (tokens.length === 0) throw new Error('Invalid expression')
  const result = parseExpression()
  if (cursor !== tokens.length || !Number.isFinite(result)) throw new Error('Invalid expression')
  return result
}

export function formatResult(value) {
  if (!Number.isFinite(value)) return 'Error'
  if (Object.is(value, -0)) return '0'
  return Number(value.toPrecision(12)).toString()
}
