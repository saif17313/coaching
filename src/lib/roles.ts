/** EduCentre has one teacher role (no staff). */
export function isTeacherAreaRole(role: string | null | undefined): boolean {
  return role === "teacher" || role === "TEACHER";
}
