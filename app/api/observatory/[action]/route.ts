import {env} from 'cloudflare:workers';
import {handleObservatory} from '@/lib/observatory.mjs';
export const dynamic='force-dynamic';
export async function GET(request:Request){return handleObservatory(request,env)}
export async function POST(request:Request){return handleObservatory(request,env)}
