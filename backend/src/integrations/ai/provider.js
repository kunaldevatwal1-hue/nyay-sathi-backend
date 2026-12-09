export class LocalOllamaProvider {
  constructor(baseUrl=process.env.OLLAMA_URL||'http://127.0.0.1:11434',model=process.env.OLLAMA_MODEL||'qwen2.5:1.5b') {
    this.baseUrl=baseUrl.replace(/\/$/,'');
    this.model=model;
  }
  async generate(prompt) {
    const response=await fetch(`${this.baseUrl}/api/generate`,{
      method:'POST',
      headers:{'content-type':'application/json'},
      body:JSON.stringify({model:this.model,prompt,stream:false,format:'json'}),
    });
    if (!response.ok) throw new Error(`Ollama unavailable (${response.status})`);
    const data=await response.json();
    try { return JSON.parse(data.response); } catch { throw new Error('Ollama returned invalid JSON'); }
  }
}
