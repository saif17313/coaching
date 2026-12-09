import {calendarFeedRoute} from '@/server/http/production-calendar-feed';
export const runtime='nodejs';
export const GET=calendarFeedRoute('student');
