// Offline projection only. No network, dispatch, or account configuration.
export function mapNotice(candidate,recipient,serial){
  const values=[candidate?.key,candidate?.label,candidate?.url,recipient,serial];
  if(values.some(x=>typeof x!=='string'||!x.trim()||/[\r\n]/.test(x)))throw Error('Incomplete mapping');
  if(new URL(candidate.url).protocol!=='https:')throw Error('HTTPS source required');
  return {id:candidate.key,message:candidate.label+' '+candidate.url,recipient,serial};
}
