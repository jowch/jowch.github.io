import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

// The art's script under a file name that changes with its content. Browsers and GitHub's servers keep files for 10 minutes,
// so under one fixed name a new page could run with an older script. A query string wouldn't do: GitHub's servers ignore it
export const source = await readFile('public/lineart.js', 'utf8')
export const hash = createHash('sha256').update(source).digest('hex').slice(0, 8)
