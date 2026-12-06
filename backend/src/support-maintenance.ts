// Scheduled entrypoint remains unconfigured. Explicit certification and enable
// flags are required; never run against gameplay D1 or a mismatched environment.
import type {Database} from './database.ts';
import {purgeExpiredSupport} from './support-retention.ts';
import {supportEnvironment} from './support-wire.ts';
export interface SupportMaintenanceEnv{
 SUPPORT_DB?:Database;SUPPORT_MODE?:string;SUPPORT_ENABLED?:string;
 SUPPORT_MAINTENANCE_ENABLED?:string;SUPPORT_MAINTENANCE_CERTIFIED?:string;
}
export async function maintainSupport(env:SupportMaintenanceEnv,now=Math.floor(Date.now()/1000)){
 if(env.SUPPORT_ENABLED!=='true'||env.SUPPORT_MAINTENANCE_ENABLED!=='true'||env.SUPPORT_MAINTENANCE_CERTIFIED!=='true'||!supportEnvironment(env.SUPPORT_MODE)||!env.SUPPORT_DB)throw Error('support_maintenance_unavailable');
 try{return await purgeExpiredSupport(env.SUPPORT_DB,env.SUPPORT_MODE,now)}
 catch{throw Error('support_maintenance_unavailable')}
}
