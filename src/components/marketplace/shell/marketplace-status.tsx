import Link from "next/link";
import { Container } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";

export function MarketplaceStatus({ title, description }: { title: string; description: string }) {
  return (
    <Container>
      <section className="max-w-prose space-y-4 py-section">
        <h1 className="text-title font-bold tracking-tight">{title}</h1>
        <p className="text-body text-muted-foreground">{description}</p>
        <Button asChild variant="outline"><Link href="/">Back to marketplace</Link></Button>
      </section>
    </Container>
  );
}
