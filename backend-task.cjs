const root='C:/Users/bande/.cache/codex-runtimes/codex-primary-runtime/dependencies';
for(const k of Object.keys(process.env))if(k.toLowerCase()==='path')delete process.env[k];
process.env.Path=root+'/node/bin;C:/Program Files/nodejs;'+root+'/native/git/cmd;C:/Windows/System32;C:/Windows';
const task=process.argv[2],base='C:/Users/bande/.codex/plugins/cache/openai-curated-remote/sites/1.1.2/scripts/';
const script={install:'install-dependencies.mjs',build:'build-site.mjs',profile:'configure-execution-profile.mjs'}[task];
if(!script)throw Error('Unknown task');process.argv=[process.execPath,base+script];import('file:///'+base+script).catch(e=>{console.error(e.message);process.exitCode=1});
