// Detect literal reuse, including spacing and punctuation changes. This cannot detect paraphrases.
export const questionKey=text=>String(text??'').normalize('NFKC').toLowerCase()
  .replace(/(\p{Script=Han})/gu,' $1 ').replace(/[^\p{L}\p{N}\p{M}]+/gu,' ').trim();

export function containsQuestion(descriptions,queries) {
  const all=descriptions.map(questionKey);
  return queries.some(query=>{
    const key=questionKey(query);
    if(key.replaceAll(' ','').length<4) return false;
    return all.some(text=>text===key||(key.includes(' ')&&(' '+text+' ').includes(' '+key+' ')));
  });
}

export function independentDescriptions(descriptions,queries) {
  if(containsQuestion(descriptions,queries)) {
    throw new Error('Check for a question copied into a description. Write the scope independently.');
  }
}
