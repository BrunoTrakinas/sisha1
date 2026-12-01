'use strict';
// R8HF2: inventory evidence must not assert physical custody or technical release.
const code=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,'_');
const pn=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,'');
const loc=v=>String(v??'').trim().toUpperCase().replace(/\s+/g,' ');
const sn=v=>{const x=pn(v);return !x||['N/A','NA','S/N','SN','-','---','NULL','SEMSN','SEMS/N'].includes(x)||/^X+$/.test(x)||x.startsWith('EXCLUIR')?'':x;};
const key=r=>JSON.stringify([pn(r.pn),sn(r.sn)]);
const receipt=r=>code(r.origem_saldo).startsWith('RECIBO_PENDENTE');
const serialRow=r=>!!String(r.sn??'').trim()||code(r.tipo_item)==='EQUIPAMENTO';
const custody=r=>code(r.origem_saldo)==='PPU_CUSTODIA_EXTERNA';
const qty=r=>Math.max(0,Number(r.quantidade)||0);
const eligiblePolicy=p=>p?.ativo===true&&p?.contabiliza_ppu===true&&p?.destino_contabilizacao==='PPU'&&p?.situacao_operacional==='DISPONIVEL';
const validDay=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const inventoryEvidence=e=>e?.origem_evento==='INVENTARIO_PPU'||e?.documento_tipo==='INVENTARIO_PPU';
async function recordPpuDocumentaryEvidence(book,equipment,row,{fileHash,fileName,observedOn,user,policy}){
 if(!equipment?.id||!pn(row.pn)||!sn(row.sn)||!loc(row.localizacao)||!validDay(observedOn)||!/^[a-f0-9]{64}$/.test(fileHash||''))throw Error('Evidência escritural sem identidade/data válida.');
 const sourceKey='PPU-ESCRITURAL:'+fileHash+':'+row.source_row+':'+pn(row.pn)+':'+sn(row.sn);
 const day=observedOn+'T00:00:00.000Z'; // date precision, NOT time of movement
 const source={source_type:'INVENTARIO_PPU',origin_event:'INVENTARIO_PPU',source_key:sourceKey,documento:fileName,arquivo:fileName,file_hash:fileHash,linha:row.source_row,observacao:'Posição escritural; conferir fisicamente antes de validar.'};
 const current=await book.getEquipment(equipment.id);
 if(!current)throw Error('Identidade não encontrada no Livro.');
 const same=code(current.categoria_local_atual)==='PPU'&&loc(current.local_atual)===loc(row.localizacao)&&eligiblePolicy(policy);
 const latest=(current.eventos||[]).find(e=>book.eventDefinesCurrentLocation(e)&&!inventoryEvidence(e));
 const later=latest&&String(latest.data_evento||'').slice(0,10)>observedOn;
 if(!(current.eventos||[]).some(e=>e.origem_evento==='INVENTARIO_PPU'&&e.origem_registro_id===sourceKey)){
  await book.addEvent(current.id,{tipo_evento:'INVENTARIO_PPU_ESCRITURAL',data_evento:day,
    local_destino:null,categoria_destino:null,anv_destino:null,documento_tipo:'INVENTARIO_PPU',
    documento:fileName,origem_evento:'INVENTARIO_PPU',origem_registro_id:sourceKey,automatico:true,
    confianca:'MEDIA',motivo:'Posição registrada no inventário; não confirma custódia nem aptidão.',
    payload:{historical_only:true,documentary_only:true,project_current_state:false,
      source_observed_on:observedOn,temporal_precision:'DATE_ONLY',localizacao_escritural:row.localizacao,
      source_section:row.source_section,source_row:row.source_row,source_sha256:fileHash}},user);
 }
 if(current.ativo===false||later)return 'HISTORICAL_EVENT';
 if(same)return 'SAME_LOCATION';
 if(!loc(current.local_atual)&&['','DESCONHECIDO','DESCONHECIDA'].includes(code(current.categoria_local_atual)))return 'HISTORICAL_EVENT';
 // Existing pending-conflict mechanism: candidate is never the current state.
 await book.upsertPendingLocationConflict(current,{
   categoria_local_atual:eligiblePolicy(policy)?'PPU':'DESCONHECIDO',
   local_atual:row.localizacao,anv_atual:null,status_atual:current.status_atual,
   condicao_atual:current.condicao_atual,confianca_localizacao:'PENDENTE',data_evento:day
 },source,user);
 return 'CONFLICT';
}
function applySerialAvailabilityGuard(rows,context){
 if(!context||!Array.isArray(context.equipments)||!Array.isArray(context.official))throw Error('Conferência serial indisponível.');
 const states=new Map(),official=new Map(),pending=new Map();
 for(const e of context.equipments){const k=key(e);if(!states.has(k))states.set(k,[]);states.get(k).push(e);}
 for(const r of context.official){const k=key(r);official.set(k,(official.get(k)||0)+1);}
 for(const r of rows)if(receipt(r)&&sn(r.sn))pending.set(key(r),(pending.get(key(r))||0)+1);
 return rows.map(r=>{
  if(!serialRow(r)||custody(r))return r;
  const k=key(r),matches=states.get(k)||[],e=matches[0],rawCount=official.get(k)||0;
  let reason=null,duplicate=false,unverified=false;
  if(!sn(r.sn)||qty(r)!==1)reason='IDENTIDADE_SERIAL_A_CONFIRMAR';
  else if(receipt(r)&&rawCount>0){reason='RECIBO_SERIAL_JA_ESCRITURADO';duplicate=true;}
  else if((receipt(r)?pending.get(k):rawCount)>1||matches.length>1)reason='IDENTIDADE_SERIAL_DUPLICADA';
  else if(!receipt(r)&&rawCount!==1)reason='IDENTIDADE_SERIAL_A_CONFIRMAR';
  else if(!e||e.ativo!==true)reason='CADASTRO_SERIAL_A_CONFIRMAR';
  else if(e.pending_conflict)reason='CONFLITO_DE_LOCALIZACAO';
  else {
    const category=code(e.categoria_local_atual),condition=code(e.condicao_atual),confidence=code(e.confianca_localizacao);
    const unknown=['','DESCONHECIDO','DESCONHECIDA','NAO_INFORMADO','NÃO_INFORMADO','A_CONFIRMAR','PENDENTE'];
    if(!unknown.includes(category)&&!['PPU',...(receipt(r)?['RECEBIMENTO']:[])].includes(category))reason='CUSTODIA_FORA_DO_PPU';
    else if((!unknown.includes(condition)&&condition!=='PRONTO_USO')||/INOPER|CANIB|CONDEN|IRREPAR|PANE|REPAR|BAIXAD|DESCART/.test(code(e.status_atual)))reason='CONDICAO_TECNICA_NAO_LIBERADA';
    else if(category==='PPU'&&loc(e.local_atual)&&loc(e.local_atual)!==loc(r.localizacao))reason='DIVERGENCIA_ESCRITURAL_FISICA';
    else if(condition!=='PRONTO_USO'||confidence!=='CONFIRMADA'||unknown.includes(category)||!loc(e.local_atual))unverified=true;
  }
  if(!reason)return {...r,serial_disponibilidade_confirmada:!unverified,
    serial_guard_status:unverified?'SALDO_ESCRITURAL_NAO_CONFIRMADO':'DISPONIBILIDADE_CONFIRMADA'};
  return {...r,quantidade_escritural:qty(r),quantidade_controlada:duplicate?0:Number(r.quantidade_controlada??r.quantidade)||0,
    quantidade_disponivel:0,disponivel_operacional:false,serial_disponibilidade_confirmada:false,serial_guard_status:'BLOQUEADO',serial_guard_reason:reason,
    localizacao_fisica_confirmada:e&&code(e.confianca_localizacao)==='CONFIRMADA'?e.local_atual:null};
 });
}
module.exports={recordPpuDocumentaryEvidence,applySerialAvailabilityGuard,serialRow,eligiblePolicy,validDay};
