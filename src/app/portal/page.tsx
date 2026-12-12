import type {Metadata} from 'next';
import {PortalClient} from '@/components/portal/PortalClient';
import './portal.css';
// The sign-in page itself is public and holds no personal data, so search engines may list it.
export const metadata:Metadata={title:'Portal • Basic Math',description:'Sign in to the Basic Math portal: Students see classes, results and fees; staff manage the centre.',robots:{index:true,follow:false}};
export default function PortalPage(){return <PortalClient/>;}
