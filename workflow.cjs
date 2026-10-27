// Windows runtime bridge for WSL-hosted workspaces. No credentials are stored here.
const root='C:/Users/bande/.cache/codex-runtimes/codex-primary-runtime/dependencies';
for(const key of Object.keys(process.env))if(key.toLowerCase()==='path')delete process.env[key];
process.env.Path=root+'/native/git/cmd;'+root+'/node/bin;C:/Windows/System32;C:/Windows';
const helper='C:/Users/bande/.codex/plugins/cache/openai-curated-remote/sites/1.1.2/scripts/site-workflow.mjs';
process.argv=[process.execPath,helper,'--project-id','appgprj_6ae09deec15c8191870d3940fb66c716'];
import('file:///'+helper).catch(()=>{console.error('Workflow bridge failed');process.exitCode=1});
