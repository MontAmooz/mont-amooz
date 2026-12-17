/// <reference types="bun-types" />
import fs from 'node:fs'
// Minimal load test for the running app (production build or dev server).
//
//   bun scripts/load-test.ts --base-url http://127.0.0.1:3100 \
//     [--path /api/v1/pamphlets] [--path /api/v1/stats ...] \
//     [--concurrency 20] [--duration 15] [--json result.json]
//
// Each path is measured separately: `concurrency` workers keep one request in
// flight for `duration` seconds, then the latencies and status codes are
// summarized (p50/p95/p99, requests/s, errors).
//
// Every request carries its own X-Forwarded-For (one per worker), so the
// in-memory edge guard (600 requests / 10 s per IP, src/proxy.ts) does not cap
// the measurement as if all load came from a single client. Do not run this
// against a public deployment: the header is only trusted behind Caddy.
export interface Sample {
  path: string
  latenciesMs: number[]
  statuses: Record<string, number>
  errors: number
  seconds: number
}

/** Nearest-rank percentile of a sorted-ascending array (0..100). */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  const rank = Math.ceil((p / 100) * sorted.length) - 1
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))]
}

function format(sample: Sample): string {
  const sorted = [...sample.latenciesMs].sort((a, b) => a - b)
  const total = sorted.length
  const statusText = Object.entries(sample.statuses)
    .sort()
    .map(([status, n]) => `${status}:${n}`)
    .join(' ')
  return (
    `${sample.path}\n` +
    `  requests ${total}  errors ${sample.errors}  ${(total / sample.seconds).toFixed(1)} req/s\n` +
    `  p50 ${percentile(sorted, 50)}ms  p95 ${percentile(sorted, 95)}ms  p99 ${percentile(sorted, 99)}ms  max ${sorted.at(-1) ?? 0}ms\n` +
    `  status ${statusText || '-'}`
  )
}

interface Options {
  baseUrl: string
  paths: string[]
  concurrency: number
  durationSec: number
  jsonFile?: string
}

export function parseArgs(argv: string[]): Options {
  const options: Options = { baseUrl: '', paths: [], concurrency: 10, durationSec: 10 }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const value = argv[i + 1]
    switch (arg) {
      case '--base-url': options.baseUrl = value; i++; break
      case '--path': options.paths.push(value); i++; break
      case '--concurrency': options.concurrency = Number(value); i++; break
      case '--duration': options.durationSec = Number(value); i++; break
      case '--json': options.jsonFile = value; i++; break
      default: throw new Error(`unknown argument: ${arg}`)
    }
  }
  if (!options.baseUrl) throw new Error('--base-url is required')
  if (options.paths.length === 0) options.paths = ['/api/v1/health']
  if (!Number.isFinite(options.concurrency) || options.concurrency < 1) throw new Error('--concurrency must be >= 1')
  if (!Number.isFinite(options.durationSec) || options.durationSec < 1) throw new Error('--duration must be >= 1')
  return options
}

async function hit(baseUrl: string, path: string, worker: number, counter: number, sample: Sample): Promise<void> {
  const started = performance.now()
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      headers: { 'X-Forwarded-For': `10.0.${worker % 250}.${counter % 250}` },
    })
    await res.arrayBuffer() // count until the body is consumed
    sample.statuses[String(res.status)] = (sample.statuses[String(res.status)] ?? 0) + 1
    if (res.status >= 500) sample.errors++
  } catch {
    sample.errors++
    sample.statuses['ERR'] = (sample.statuses['ERR'] ?? 0) + 1
  } finally {
    sample.latenciesMs.push(performance.now() - started)
  }
}

async function measure(options: Options, path: string): Promise<Sample> {
  const sample: Sample = { path, latenciesMs: [], statuses: {}, errors: 0, seconds: 0 }
  const startedAt = Date.now()
  const deadline = startedAt + options.durationSec * 1000
  let counter = 0
  const worker = async (id: number) => {
    while (Date.now() < deadline) {
      counter++
      await hit(options.baseUrl, path, id, counter, sample)
    }
  }
  await Promise.all(Array.from({ length: options.concurrency }, (_, id) => worker(id)))
  sample.seconds = (Date.now() - startedAt) / 1000
  return sample
}

async function main(): Promise<number> {
  let options: Options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`load-test: ${error instanceof Error ? error.message : String(error)}`)
    return 2
  }
  console.log(`load-test: ${options.baseUrl}  concurrency ${options.concurrency}  duration ${options.durationSec}s`)
  const samples: Sample[] = []
  for (const path of options.paths) {
    const sample = await measure(options, path)
    samples.push(sample)
    console.log(format(sample))
  }
  if (options.jsonFile) {
    const sorted = Object.fromEntries(
      samples.map((sample) => {
        const lat = [...sample.latenciesMs].sort((a, b) => a - b)
        return [
          sample.path,
          {
            requests: lat.length,
            errors: sample.errors,
            statuses: sample.statuses,
            p50: percentile(lat, 50),
            p95: percentile(lat, 95),
            p99: percentile(lat, 99),
            max: lat.at(-1) ?? 0,
          },
        ]
      })
    )
    fs.writeFileSync(options.jsonFile, JSON.stringify(sorted, null, 2) + '\n')
    console.log(`load-test: wrote ${options.jsonFile}`)
  }
  return 0
}

if (import.meta.main) process.exit(await main())
