import Link from "next/link";

/** Contact lines for the privacy policy, from the site's own published contact settings. */
export default function PrivacyContact({ email, phone }: { email: string | null; phone: string | null }) {
  return (
    <ul className="list-disc pl-6 space-y-1">
      {email ? (
        <li>
          Email:{" "}
          <a className="text-primary underline" href={`mailto:${email}`}>
            {email}
          </a>
        </li>
      ) : null}
      {phone ? <li>Phone: {phone}</li> : null}
      <li>
        <Link className="text-primary underline" href="/#contact-info">
          Contact / যোগাযোগ
        </Link>
      </li>
    </ul>
  );
}
