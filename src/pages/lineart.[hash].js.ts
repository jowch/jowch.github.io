import type { APIRoute } from 'astro'
import { source, hash } from '../lib/lineart'

export const getStaticPaths = () => [{ params: { hash } }]
export const GET: APIRoute = () => new Response(source, { headers: { 'content-type': 'text/javascript' } })
