// Development only. Netlify functions use the persistent site store.
export function localStore(){
  const rows=new Map()
  return {
    async getWithMetadata(key){return structuredClone(rows.get(key))},
    async setJSON(key,data,{onlyIfNew,onlyIfMatch}){
      const row=rows.get(key)
      if(onlyIfNew?!!row:row?.etag!==onlyIfMatch)return {modified:false}
      rows.set(key,{data:structuredClone(data),etag:crypto.randomUUID()})
      return {modified:true}
    }
  }
}
