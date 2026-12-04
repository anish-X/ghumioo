import { stayPhotoCredits } from "@/data/fixtures/stays/catalogue";

export function StayPhotoCredits({ credits = stayPhotoCredits }: { credits?: typeof stayPhotoCredits }) {
  return (
    <details className="border-t pt-2 text-label text-muted-foreground">
      <summary className="focus-ring w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
      <p>Area photographs resized and cropped for display.</p>
      <ul className="mt-2 space-y-2">
        {credits.map(({ title, author, url, license, licenseUrl }) => (
          <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
            <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
        ))}
      </ul>
    </details>
  );
}
