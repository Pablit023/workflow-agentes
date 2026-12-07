// Comprueba que MODELO_FRONTMATTER (hooks/modelos.ts) coincide con el `model:` de agents/*.md.
// Lo ejecuta la CI; los tests del plugin no pueden leer archivos del repo.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const raiz = process.argv[2] ?? '.'
const fuente = readFileSync(join(raiz, 'hooks', 'modelos.ts'), 'utf8')
const bloque = fuente.match(/MODELO_FRONTMATTER[^=]*=\s*\{([\s\S]*?)\}/)
if (!bloque) {
  console.error('No se encontró MODELO_FRONTMATTER en hooks/modelos.ts')
  process.exit(1)
}
const tabla = Object.fromEntries([...bloque[1].matchAll(/(\w+)\s*:\s*'(\w+)'/g)].map(m => [m[1], m[2]]))

const errores = []
const vistos = new Set()
for (const archivo of readdirSync(join(raiz, 'agents')).filter(a => a.endsWith('.md'))) {
  const texto = readFileSync(join(raiz, 'agents', archivo), 'utf8')
  const nombre = texto.match(/^name:\s*(\S+)/m)?.[1]
  const modelo = texto.match(/^model:\s*(\S+)/m)?.[1]
  if (!nombre) continue
  vistos.add(nombre)
  if (!(nombre in tabla)) errores.push(`${archivo}: el rol "${nombre}" no está en MODELO_FRONTMATTER`)
  else if (tabla[nombre] !== modelo)
    errores.push(`${archivo}: model "${modelo}" pero MODELO_FRONTMATTER dice "${tabla[nombre]}"`)
}
for (const rol of Object.keys(tabla)) {
  if (!vistos.has(rol)) errores.push(`MODELO_FRONTMATTER tiene "${rol}" y no hay agents/${rol}.md`)
}

if (errores.length) {
  console.error('Modelos desincronizados:\n- ' + errores.join('\n- '))
  process.exit(1)
}
console.log(`Modelos sincronizados (${vistos.size} roles).`)
