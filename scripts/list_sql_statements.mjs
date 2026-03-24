import { readFile } from 'node:fs/promises'

const filePath = process.argv[2]

if (!filePath) {
  console.error('Missing SQL file path')
  process.exit(1)
}

const sqlText = (await readFile(filePath, 'utf8')).trim()

const splitSqlStatements = (input) => {
  const statements = []
  let current = ''
  let inSingleQuote = false
  let inDoubleQuote = false

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]
    const nextChar = input[index + 1]

    current += char

    if (char === "'" && !inDoubleQuote) {
      if (inSingleQuote && nextChar === "'") {
        current += nextChar
        index += 1
        continue
      }

      inSingleQuote = !inSingleQuote
      continue
    }

    if (char === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote
      continue
    }

    if (char === ';' && !inSingleQuote && !inDoubleQuote) {
      const statement = current.trim()
      if (statement) {
        statements.push(statement)
      }
      current = ''
    }
  }

  const tail = current.trim()
  if (tail) {
    statements.push(tail)
  }

  return statements
}

const shouldSkipStatement = (statement) => {
  const normalized = statement.trim().toLowerCase()
  return normalized === 'create extension if not exists "pgcrypto";'
    || normalized === 'create extension if not exists "pgcrypto"'
}

for (const statement of splitSqlStatements(sqlText)) {
  if (shouldSkipStatement(statement)) {
    continue
  }

  process.stdout.write(`${Buffer.from(statement, 'utf8').toString('base64')}\n`)
}
