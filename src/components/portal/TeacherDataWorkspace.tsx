'use client';
import {useEffect,type ReactNode} from 'react';
/** The portal has one source of truth: registered operational records. */
export function TeacherDataWorkspace({userId,mode,children}:{userId:string;mode:string;teacher:boolean;children:ReactNode}){
 useEffect(()=>{try{localStorage.removeItem('educentre-record-scope-v2:'+userId);}catch{}},[userId]);
 return <div className="portal-view" key={mode}>{children}</div>;
}
