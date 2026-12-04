import {existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {CODEX} from './codex.mjs';

// Canonical real team agents (Phase 0).
// Codex is optional legacy only and is disabled by default so live mode never depends on Codex CLI.
export const TEAM_AGENT_DEFINITIONS={
 muse:{
  id:'muse',
  label:'灵 (Muse)',
  roleTitle:'首席协调',
  channel:'cloud-hub',
  legacy:false,
  description:'首席协调官与路由中枢：拆解需求、分派任务、跨面同步与收口汇报'
 },
 antigravity:{
  id:'antigravity',
  label:'Antigravity',
  roleTitle:'架构评审',
  channel:'bridge:/antigravity',
  legacy:false,
  description:'首席架构师与疑难攻坚手：方案评审、跨系统架构设计、疑难问题诊断破局'
 },
 dsh:{
  id:'dsh',
  label:'DSH',
  roleTitle:'独立验证',
  channel:'bridge:dsh-baton',
  legacy:false,
  description:'独立验证官与 QA 门禁：独立运行构建、端到端实测与验收核查'
 },
 codebuddy:{
  id:'codebuddy',
  label:'CodeBuddy',
  roleTitle:'代码执行',
  channel:'bridge:codebuddy-p',
  legacy:false,
  description:'主力代码执行者：按批准方案编写代码、重构、补单测与常规故障修复'
 },
 teleagent:{
  id:'teleagent',
  label:'TeleAgent',
  roleTitle:'智能顾问',
  channel:'bridge:/teleagent',
  legacy:false,
  description:'AI 问答与辅助顾问：通过独立只读通道提供咨询、思路补充与信息分析'
 },
 workbuddy:{
  id:'workbuddy',
  label:'WorkBuddy（本地）',
  roleTitle:'本地执行器',
  channel:'local-workbuddy',
  legacy:true,
  description:'可选本机 WorkBuddy 桌面/ACP 兼容通道'
 },
 codex:{
  id:'codex',
  label:'Codex（可选旧版）',
  roleTitle:'旧版执行器',
  channel:'local-codex',
  legacy:true,
  description:'可选旧版 Codex CLI 通道，默认关闭，不作为进入真实模式的前提'
 }
};

export const REAL_TEAM_AGENT_IDS=['muse','antigravity','dsh','codebuddy','teleagent'];
export const ALL_AGENT_IDS=Object.keys(TEAM_AGENT_DEFINITIONS);

export function normalizeAgentId(raw){
 const value=String(raw??'').trim().toLowerCase();
 if(!value)return '';
 return ALL_AGENT_IDS.includes(value)?value:'';
}

export function parseAgentList(input){
 const list=Array.isArray(input)?input:String(input??'').split(',');
 const result=[];
 for(const item of list){
  const id=normalizeAgentId(item);
  if(id&&!result.includes(id))result.push(id);
 }
 return result;
}

function readJsonFile(filePath){
 try{
  if(!existsSync(filePath))return null;
  return JSON.parse(readFileSync(filePath,'utf8'));
 }catch{
  return null;
 }
}

// Resolve configured agent list in priority order:
// 1. OPC_AGENTS env var (comma-separated, e.g. "muse,antigravity,dsh,codebuddy,teleagent")
// 2. <dataDir>/agents.json ({ agents: [...] })
// 3. <dataDir>/deployment.json ({ agents: [...] })
// 4. Default real team agents (without Codex)
export function loadConfiguredAgents({dataDir,env=process.env}={}){
 if(env.OPC_AGENTS!==undefined){
  const fromEnv=parseAgentList(env.OPC_AGENTS);
  if(fromEnv.length)return {agents:fromEnv,source:'env:OPC_AGENTS'};
 }
 if(dataDir){
  const agentsConfig=readJsonFile(path.join(dataDir,'agents.json'));
  const fromAgentsFile=parseAgentList(agentsConfig?.agents);
  if(fromAgentsFile.length)return {agents:fromAgentsFile,source:'file:agents.json'};

  const deployConfig=readJsonFile(path.join(dataDir,'deployment.json'));
  const fromDeploy=parseAgentList(deployConfig?.agents);
  if(fromDeploy.length)return {agents:fromDeploy,source:'file:deployment.json'};
 }
 return {agents:[...REAL_TEAM_AGENT_IDS],source:'default:team'};
}

export function isCodexCliAvailable(){
 return Boolean(CODEX&&existsSync(CODEX));
}

export function buildAgentCatalog({configuredAgents,workbuddyStatus=null,codexDesktopConnected=false}={}){
 const enabledSet=new Set(configuredAgents&&configuredAgents.length?configuredAgents:REAL_TEAM_AGENT_IDS);
 const codexInstalled=isCodexCliAvailable();
 const wbInstalled=Boolean(workbuddyStatus?.installed);
 const wbConnected=Boolean(workbuddyStatus?.connected);

 return [...enabledSet].map(id=>{
  const def=TEAM_AGENT_DEFINITIONS[id];
  if(!def)return null;
  if(id==='codex'){
   return {
    ...def,
    enabled:true,
    configured:true,
    installed:codexInstalled,
    connected:codexInstalled&&codexDesktopConnected,
    dispatchMode:codexInstalled?'codex-sync':'unavailable',
    statusText:codexInstalled?(codexDesktopConnected?'Codex 桌面已连接':'Codex CLI 已发现'):'已配置但未找到 Codex CLI'
   };
  }
  if(id==='workbuddy'){
   return {
    ...def,
    enabled:true,
    configured:true,
    installed:wbInstalled,
    connected:wbConnected,
    dispatchMode:wbInstalled||wbConnected?'workbuddy':'unavailable',
    statusText:wbConnected?'WorkBuddy 已验证连接':wbInstalled?'已发现 WorkBuddy 执行器':'已配置但未安装 WorkBuddy'
   };
  }
  if(id==='codebuddy'){
   return {
    ...def,
    enabled:true,
    configured:true,
    installed:wbInstalled,
    connected:wbConnected,
    dispatchMode:'phase0-queue',
    statusText:wbConnected?'本机 WorkBuddy 已连接（Bridge/Hub 通道待 Phase 1 接入）':'已配置 · 待 Phase 1 接入 Bridge/Hub'
   };
  }
  return {
   ...def,
   enabled:true,
   configured:true,
   installed:false,
   connected:false,
   dispatchMode:'phase0-queue',
   statusText:'已配置 · 待后续阶段接入 Hub/Bridge'
  };
 }).filter(Boolean);
}

export function buildConnectionSummary({agentsCatalog,activeTasksCount=0,mode='live',codexEnabled=false,workbuddyStatus=null,desktop=false}={}){
 const codexCli=isCodexCliAvailable();
 const codexReady=Boolean(codexEnabled&&codexCli);
 const wbConnected=Boolean(workbuddyStatus?.connected);
 const configuredCount=agentsCatalog.length;
 const connectedNames=agentsCatalog.filter(a=>a.connected).map(a=>a.label);

 let summary;
 if(mode==='demo'){
  summary='演示模式 · 不调用模型';
 }else if(activeTasksCount>0){
  summary=`真实模式 · ${activeTasksCount} 个任务进行中`;
 }else if(connectedNames.length){
  summary=`真实模式 · 已连接 ${connectedNames.join(' / ')}（共配置 ${configuredCount} 个 Agent）`;
 }else if(configuredCount>0){
  summary=`真实模式 · 已配置 ${configuredCount} 个团队 Agent（待接通执行通道）`;
 }else{
  summary='真实模式 · 尚未配置 Agent';
 }

 return {
  ready:configuredCount>0,
  mode:mode==='demo'?'demo':'live',
  summary,
  configuredAgents:agentsCatalog.map(a=>a.id),
  agents:agentsCatalog,
  codex:codexReady,
  codexEnabled:Boolean(codexEnabled),
  codexInstalled:codexCli,
  workbuddy:wbConnected,
  workbuddyStatus:workbuddyStatus||{installed:false,connected:false,desktopRunning:false},
  desktop:Boolean(codexReady&&desktop),
  lastSync:Date.now()
 };
}
