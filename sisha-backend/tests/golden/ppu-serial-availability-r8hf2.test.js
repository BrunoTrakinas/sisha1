'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {applySerialAvailabilityGuard,recordPpuDocumentaryEvidence}=require('../../src/services/ppuSerialAvailabilityGuardService');
const {applyLocrecReceiptLocations,buildEffectivePpuAvailability,operationalQuantity}=require('../../src/services/ppuEffectiveAvailabilityService');
const r={pn:'FIXTURE',sn:'0001',quantidade:1,quantidade_disponivel:1,localizacao:'A-1',origem_saldo:'PPU_OFICIAL'};
const e={id:1,pn:'FIXTURE',sn:'0001',ativo:true,categoria_local_atual:'PPU',local_atual:'A-1',condicao_atual:'PRONTO_USO',status_atual:'PRONTO_USO',confianca_localizacao:'CONFIRMADA'};
const policy={ativo:true,contabiliza_ppu:true,destino_contabilizacao:'PPU',situacao_operacional:'DISPONIVEL'};
const ctx=(x=e,official=[r])=>({equipments:x?[x]:[],official});
test('R8HF2 blocks contradictory serial evidence but distinguishes unconfirmed legacy balance',()=>{
 const spare={pn:'FIXTURE',quantidade:7,localizacao:'A-1',origem_saldo:'PPU_OFICIAL'};
 for(const patch of [{categoria_local_atual:'RECEX'},{condicao_atual:'INOPERANTE'},{condicao_atual:'CANIBAL'},{condicao_atual:'AGUARDANDO_TESTE'},{pending_conflict:true},{local_atual:'B-1'},{ativo:false},{status_atual:'EM_REPARO'}]){
  const out=applySerialAvailabilityGuard([r,spare],ctx({...e,...patch}));
  assert.equal(operationalQuantity(out[0]),0);assert.equal(out[0].quantidade,1);assert.equal(out[1],spare);
 }
 const verified=applySerialAvailabilityGuard([r],ctx())[0];
 assert.equal(operationalQuantity(verified),1);assert.equal(verified.serial_disponibilidade_confirmada,true);
 for(const patch of [{condicao_atual:'DESCONHECIDA'},{confianca_localizacao:'ALTA'},{categoria_local_atual:'DESCONHECIDO',local_atual:null}]){
  const unverified=applySerialAvailabilityGuard([r],ctx({...e,...patch}))[0];
  assert.equal(operationalQuantity(unverified),1);assert.equal(unverified.serial_disponibilidade_confirmada,false);
  assert.equal(unverified.serial_guard_status,'SALDO_ESCRITURAL_NAO_CONFIRMADO');
 }
 assert.equal(operationalQuantity(applySerialAvailabilityGuard([r],ctx(null))[0]),0);
 assert.equal(operationalQuantity(applySerialAvailabilityGuard([r],ctx(e,[r,r]))[0]),0);
 assert.throws(()=>applySerialAvailabilityGuard([r],null));
});
test('R8HF2 receipt identity is never duplicated by stock or LOCREC',()=>{
 const receipt={...r,origem_saldo:'RECIBO_PENDENTE',recebimento_id:1,recebimento_item_id:1,numero_recibo:'R-1'};
 const out=applySerialAvailabilityGuard([r,receipt],ctx());
 assert.equal(out[1].quantidade_disponivel,0);assert.equal(out[1].quantidade_controlada,0);
 assert.equal(out[1].serial_guard_reason,'RECIBO_SERIAL_JA_ESCRITURADO');
 const other={...receipt,sn:'0002',recebimento_item_id:2};
 const mapped=applyLocrecReceiptLocations([receipt,other],[{numero_recibo:'R-1',pn:'FIXTURE',qtd_documental:2,qtd_auditada_aplicada:2,loc_escolhida:'B-1',destino_indicado:'PPU'}]);
 assert.deepEqual(mapped.map(x=>x.sn),['0001','0002']);
 assert.equal(buildEffectivePpuAvailability(mapped,[],[]).rows.length,2);
});
test('R8HF2 documentary evidence cannot move equipment or change condition; date not import time',async()=>{
 const calls=[];
 const state={...e,categoria_local_atual:'RECEX',local_atual:'Z',condicao_atual:'INOPERANTE',eventos:[]};
 const book={getEquipment:async()=>state,eventDefinesCurrentLocation:x=>!x.payload?.historical_only,
 addEvent:async(id,event)=>{calls.push(['event',event]);state.eventos.push(event);},
 upsertPendingLocationConflict:async(eq,candidate,source)=>calls.push(['conflict',candidate,source])};
 const opt={fileHash:'a'.repeat(64),fileName:'fixture.xls',observedOn:'2026-11-26',policy};
 assert.equal(await recordPpuDocumentaryEvidence(book,state,{...r,source_row:10},opt),'CONFLICT');
 assert.equal(calls[0][1].local_destino,null);assert.equal(calls[0][1].payload.historical_only,true);
 assert.equal(calls[0][1].payload.source_observed_on,'2026-11-26');
 assert.equal(calls[1][1].condicao_atual,'INOPERANTE');assert.equal(state.local_atual,'Z');
 await recordPpuDocumentaryEvidence(book,state,{...r,source_row:10},opt);
 assert.equal(calls.filter(x=>x[0]==='event').length,1);
 calls.length=0;state.eventos.unshift({data_evento:'2026-11-27T12:00:00Z',origem_evento:'MANUAL'});
 assert.equal(await recordPpuDocumentaryEvidence(book,state,{...r,source_row:11},opt),'HISTORICAL_EVENT');
 assert.equal(calls.length,1);
 calls.length=0;state.eventos=[];
 await recordPpuDocumentaryEvidence(book,state,{...r,source_row:12},{...opt,policy:{...policy,contabiliza_ppu:false}});
 assert.equal(calls[1][1].categoria_local_atual,'DESCONHECIDO');
});

test('R8HF2 Radar describes pending availability in plain Portuguese without changing internal status codes',()=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const src=fs.readFileSync(path.join(__dirname,'../../../sisha-frontend/src/pages/ConsultaItens.jsx'),'utf8');
 assert.match(src,/saldo para consulta/);
 assert.match(src,/falta confirmar localização ou condição de uso/);
 assert.match(src,/Registrado no sistema — disponibilidade ainda não confirmada/);
 assert.match(src,/serialReviewLabel\(saldo\.serial_guard_reason\)/);
 assert.match(src,/SALDO_ESCRITURAL_NAO_CONFIRMADO/);
 assert.doesNotMatch(src,/Saldo escritural|un seriais escriturais|Escritural • não disponível/);
});
