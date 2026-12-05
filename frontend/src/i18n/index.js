import am from './am.json'
import en from './en.json'
import om from './om.json'
import ti from './ti.json'

export const languages = [
  { code: 'am', complete: true },
  { code: 'om', complete: false },
  { code: 'ti', complete: false },
  { code: 'en', complete: true },
]

const dictionaries = { am, en, om, ti }

function readPath(dictionary, key) {
  return key.split('.').reduce((value, part) => value?.[part], dictionary)
}

export function translate(language, key) {
  const selected = dictionaries[language] || am
  const selectedText = readPath(selected, key)
  if (typeof selectedText === 'string') return selectedText
  const englishText = readPath(en, key)
  return typeof englishText === 'string' ? englishText : readPath(am, key) || key
}

export { am, en, om, ti }
