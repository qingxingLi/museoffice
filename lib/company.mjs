import {ALL_AGENT_IDS,TEAM_AGENT_DEFINITIONS,normalizeAgentId} from './agents.mjs';
export const defaultCompany={name:'OPC',subtitle:'一人公司'};
export function updateCompany(state,input){
 const name=String(input?.name??'').trim();
 const rawSubtitle=input?.subtitle===undefined?(state.company?.subtitle??defaultCompany.subtitle):input.subtitle;
 const subtitle=String(rawSubtitle??'').trim();
 if(!name||[...name].length>24||/[\u0000-\u001f\u007f]/.test(name))throw Error('公司名称需要 1～24 个可显示字符');
 if([...subtitle].length>32||/[\u0000-\u001f\u007f]/.test(subtitle))throw Error('公司说明最多 32 个可显示字符');
 state.company={name,subtitle};
 return state.company;
}
export function bindAgent(state,{roleId,agent},allowedAgents=ALL_AGENT_IDS){
 const normalized=normalizeAgentId(agent);
 const allowed=Array.isArray(allowedAgents)&&allowedAgents.length?allowedAgents:ALL_AGENT_IDS;
 if(!normalized||!allowed.includes(normalized)){
  const labels=allowed.map(id=>TEAM_AGENT_DEFINITIONS[id]?.label||id).join(' / ');
  throw Error(`请选择已配置的 Agent：${labels}`);
 }
 const role=state.roles.find(r=>r.id===roleId);
 if(!role)throw Error('岗位不存在');
 if(role.vacant)throw Error('空位未启用，不能绑定 Agent');
 role.agent=normalized;
 return role;
}

export function deploymentCompanyName(value){const prefix=String(value??'').trim().replace(/\s*opc$/i,'').trim();if(!prefix)throw Error('请输入 OPC 名称，例如 小林');const name=prefix+'OPC';updateCompany({}, {name});return name;}
