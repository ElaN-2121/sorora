import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from './Button.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { ApiError } from '../lib/api.js'
import { evaluateExpression, formatResult } from '../lib/calculator.js'

const PHONE_KEY = 'account'

function storedPhone() {
  try {
    return typeof localStorage === 'undefined' ? '' : localStorage.getItem(PHONE_KEY) || ''
  } catch {
    return ''
  }
}

const keyRows = [
  [
    { label: '2nd', action: 'inverse', aria: 'Toggle inverse functions' },
    { label: 'DEG', action: 'angle', aria: 'Toggle degrees or radians' },
    { label: 'MC', action: 'memory-clear', aria: 'Memory clear' },
    { label: 'MR', action: 'memory-recall', aria: 'Memory recall' },
    { label: 'M+', action: 'memory-add', aria: 'Add to memory' },
    { label: 'M−', action: 'memory-subtract', aria: 'Subtract from memory' },
  ],
  [
    { label: 'sin', inverseLabel: 'sin⁻¹', action: 'function-sin' },
    { label: 'cos', inverseLabel: 'cos⁻¹', action: 'function-cos' },
    { label: 'tan', inverseLabel: 'tan⁻¹', action: 'function-tan' },
    { label: '√x', action: 'sqrt', aria: 'Square root' },
    { label: 'x²', action: 'square', aria: 'Square' },
    { label: 'xʸ', action: 'power', aria: 'Power' },
  ],
  [
    { label: 'log', action: 'function-log', aria: 'Base ten logarithm' },
    { label: 'ln', action: 'function-ln', aria: 'Natural logarithm' },
    { label: '1/x', action: 'reciprocal', aria: 'Reciprocal' },
    { label: 'π', action: 'insert', value: 'π', aria: 'Pi' },
    { label: 'e', action: 'insert', value: 'e', aria: 'Euler number' },
    { label: '!', action: 'factorial', aria: 'Factorial' },
  ],
  [
    { label: '(', action: 'insert', value: '(' },
    { label: ')', action: 'insert', value: ')' },
    { label: '%', action: 'percent', aria: 'Percent' },
    { label: 'AC', action: 'clear', aria: 'All clear' },
    { label: '⌫', action: 'backspace', aria: 'Backspace' },
    { label: '÷', action: 'insert', value: '/', aria: 'Divide' },
  ],
  [
    ...['7', '8', '9'].map((value) => ({ label: value, action: 'insert', value })),
    { label: '×', action: 'insert', value: '*', aria: 'Multiply' },
    { label: '−', action: 'insert', value: '-', aria: 'Subtract' },
    { label: '+', action: 'insert', value: '+', aria: 'Add' },
  ],
  [
    ...['4', '5', '6'].map((value) => ({ label: value, action: 'insert', value })),
    { label: '±', action: 'sign', aria: 'Change sign' },
    { label: 'ANS', action: 'answer', aria: 'Last answer' },
    { label: '⌫', action: 'backspace', aria: 'Backspace' },
  ],
  [
    ...['1', '2', '3'].map((value) => ({ label: value, action: 'insert', value })),
    { label: '0', action: 'insert', value: '0' },
    { label: '.', action: 'insert', value: '.' },
    { label: '=', action: 'equals', aria: 'Equals', primary: true },
  ],
]

function preview(expression, angleMode) {
  if (!expression) return ''
  try {
    return formatResult(evaluateExpression(expression, angleMode))
  } catch {
    return ''
  }
}

export function Calculator({ onSetup }) {
  const navigate = useNavigate()
  const { signIn, connectionStatus, clearConnectionError } = useAuth()
  const [expression, setExpression] = useState('')
  const [result, setResult] = useState('')
  const [answer, setAnswer] = useState(0)
  const [memory, setMemory] = useState(0)
  const [angleMode, setAngleMode] = useState('DEG')
  const [inverse, setInverse] = useState(false)
  const [justEvaluated, setJustEvaluated] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [connectError, setConnectError] = useState('')
  const holdTimer = useRef(null)

  const clearHold = useCallback(() => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current)
    holdTimer.current = null
  }, [])

  useEffect(() => clearHold, [clearHold])

  function enter(value, startsNewEntry = true) {
    setExpression((current) => (justEvaluated && startsNewEntry ? value : current + value))
    setResult('')
    setConnectError('')
    setJustEvaluated(false)
  }

  async function calculate() {
    if (!expression || connecting) return
    setConnectError('')
    const phone = storedPhone()
    if (/^\d{4,8}$/.test(expression) && phone) {
      setConnecting(true)
      try {
        const session = await signIn({ phone, pin: expression })
        navigate('/transition', {
          replace: true,
          state: { nextRoute: session.user?.onboarded ? '/app' : '/onboarding' },
        })
        return
      } catch (error) {
        if (error instanceof ApiError && error.code === 'LOCKED') {
          setResult('Error')
          setJustEvaluated(true)
          return
        }
        if (error instanceof ApiError && error.isConnectionError) {
          setConnectError(error.message || 'Could not connect. Try again.')
          setResult('Error')
          setJustEvaluated(true)
          return
        }
      } finally {
        setConnecting(false)
      }
    }
    try {
      const value = evaluateExpression(expression, angleMode)
      const formatted = formatResult(value)
      setResult(formatted)
      setAnswer(value)
    } catch {
      setResult('Error')
    }
    setJustEvaluated(true)
  }

  function wrapFunction(name) {
    const functionName = inverse && ['sin', 'cos', 'tan'].includes(name) ? `a${name}` : name
    if (expression && preview(expression, angleMode)) {
      setExpression(`${functionName}(${expression})`)
    } else {
      enter(`${functionName}(`, false)
      return
    }
    setResult('')
    setConnectError('')
    setJustEvaluated(false)
  }

  function applyKey(key) {
    switch (key.action) {
      case 'insert':
        enter(key.value, /^[0-9.]$/.test(key.value))
        break
      case 'clear':
        setExpression('')
        setResult('')
        setConnectError('')
        clearConnectionError()
        setJustEvaluated(false)
        break
      case 'backspace':
        setExpression((current) => current.slice(0, -1))
        setResult('')
        setConnectError('')
        setJustEvaluated(false)
        break
      case 'equals':
        void calculate()
        break
      case 'inverse':
        setInverse((value) => !value)
        break
      case 'angle':
        setAngleMode((value) => (value === 'DEG' ? 'RAD' : 'DEG'))
        break
      case 'function-sin':
      case 'function-cos':
      case 'function-tan':
        wrapFunction(key.action.replace('function-', ''))
        break
      case 'function-log':
        wrapFunction('log')
        break
      case 'function-ln':
        wrapFunction('ln')
        break
      case 'sqrt':
        wrapFunction('sqrt')
        break
      case 'square':
        enter('^2', false)
        break
      case 'power':
        enter('^', false)
        break
      case 'reciprocal':
        if (expression && preview(expression, angleMode)) setExpression(`1/(${expression})`)
        else enter('1/(', false)
        setResult('')
        setJustEvaluated(false)
        break
      case 'factorial':
        enter('!', false)
        break
      case 'percent':
        enter('%', false)
        break
      case 'sign':
        if (!expression) enter('-', false)
        else {
          setExpression(`-(${expression})`)
          setResult('')
          setJustEvaluated(false)
        }
        break
      case 'answer':
        enter(formatResult(answer))
        break
      case 'memory-clear':
        setMemory(0)
        break
      case 'memory-recall':
        enter(formatResult(memory))
        break
      case 'memory-add':
      case 'memory-subtract': {
        const value = Number(result || preview(expression, angleMode))
        if (Number.isFinite(value)) setMemory((current) => current + (key.action === 'memory-add' ? value : -value))
        break
      }
      default:
        break
    }
  }

  useEffect(() => {
    function onKeyDown(event) {
      const tag = event.target?.tagName
      if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
        if (event.key === 'Enter' || event.key === ' ') return
      }
      if (/^[0-9.]$/.test(event.key) || ['+', '-', '*', '/', '^', '(', ')', '%', '!'].includes(event.key)) {
        event.preventDefault()
        applyKey({ action: 'insert', value: event.key })
      } else if (event.key === 'Enter' || event.key === '=') {
        event.preventDefault()
        void calculate()
      } else if (event.key === 'Backspace') {
        event.preventDefault()
        applyKey({ action: 'backspace' })
      } else if (event.key === 'Escape') {
        applyKey({ action: 'clear' })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  function startHold() {
    clearHold()
    holdTimer.current = window.setTimeout(onSetup, 2000)
  }

  const shownResult = result || preview(expression, angleMode) || '0'

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex min-h-dvh w-full max-w-xl flex-col bg-background px-3 py-5 text-text focus:outline-none"
      onPointerDown={startHold}
      onPointerUp={clearHold}
      onPointerCancel={clearHold}
      onPointerLeave={clearHold}
    >
      <header className="mb-4 flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Calculator</h1>
        <div className="flex items-center gap-2">
          <Button
            className="sr-only focus:not-sr-only border-border bg-surface text-text"
            onClick={onSetup}
          >
            Open calculator setup
          </Button>
          <span className="text-sm text-text-muted">{angleMode}</span>
        </div>
      </header>
      <section
        className="mb-4 flex min-h-36 select-none flex-col justify-end rounded-card border border-border bg-surface px-4 py-3 text-right"
        aria-label="Calculator display. Hold anywhere on the calculator screen for two seconds to open setup."
      >
        <p className="min-h-8 break-all text-lg text-text-muted" aria-label="Expression">
          {expression || '0'}
        </p>
        <output className="min-h-12 break-all text-4xl font-medium" aria-live="polite" aria-label="Result">
          {connecting ? '…' : shownResult}
        </output>
      </section>
      {connecting ? (
        <p role="status" aria-live="polite" className="mb-3 rounded-control border border-border bg-surface px-3 py-2 text-sm text-text">
          {connectionStatus === 'waking' ? 'Connecting… server may be waking up.' : 'Connecting…'}
        </p>
      ) : null}
      {connectError ? (
        <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-control border border-danger bg-surface px-3 py-2 text-sm text-danger">
          <span>Could not connect. Check your connection and try again.</span>
          <Button
            className="bg-background text-text"
            onClick={() => void calculate()}
            aria-label="Retry connection"
          >
            Try again
          </Button>
        </div>
      ) : null}
      <div className="grid flex-1 grid-cols-5 gap-2 sm:grid-cols-6" aria-label="Calculator keys">
        {keyRows.flat().map((key, index) => {
          const label = key.action === 'angle' ? angleMode : key.inverseLabel && inverse ? key.inverseLabel : key.label
          const isSelected = key.action === 'angle' && angleMode === 'RAD'
          return (
            <Button
              key={`${key.action}-${key.value || key.label}-${index}`}
              className={`w-full px-1 ${key.primary ? 'bg-primary text-primary-contrast' : 'bg-surface text-text'} ${isSelected ? 'border-primary' : 'border-border'}`}
              aria-label={key.aria || label}
              aria-pressed={['angle', 'inverse'].includes(key.action) ? (key.action === 'angle' ? angleMode === 'RAD' : inverse) : undefined}
              disabled={connecting && key.action === 'equals'}
              onClick={() => applyKey(key)}
            >
              {label}
            </Button>
          )
        })}
      </div>
    </main>
  )
}
