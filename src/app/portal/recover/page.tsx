import type {Metadata} from 'next';
import {RecoverWithCode} from '@/components/portal/AccessRecovery';
import '../portal.css';
export const metadata:Metadata={title:'Recover your account | Basic Math',robots:{index:false,follow:false},referrer:'no-referrer'};
export default function Recover(){return <RecoverWithCode/>;}
