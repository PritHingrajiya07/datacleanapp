import { Mail } from "lucide-react";

const CONTACT_EMAIL = "prit.analyst@gmail.com";

const SPECIALTIES = [
  "🧹 Data Cleaning & Transformation",
  "📈 Interactive Dashboards & Visualizations",
  "⚙️ Business Process Automation",
  "🗄️ Large Datasets & ERP Data Analytics",
  "🎯 Business Insights & Reporting",
];

/** Promo and contact card shown on the Visual page (plus downloaded PNG) and in the Home Q&A section. */
export function BusinessInsightsCard({ asLink = true }: { asLink?: boolean }) {
  return (
    <div className="rounded-xl border border-primary/30 bg-accent/60 px-5 py-5 text-left text-sm text-foreground space-y-3">
      <div className="space-y-1">
        <p className="text-base font-bold text-foreground">
          🚀 Transform Your Data Into Business Insights!
        </p>
        <p className="text-muted-foreground">
          📊 Need professional dashboards, interactive charts, or smart automation for your business?
        </p>
      </div>

      <div className="space-y-2">
        <p className="font-semibold text-foreground">💡 I specialize in:</p>
        <div className="flex flex-wrap gap-1.5">
          {SPECIALTIES.map((item) => (
            <span
              key={item}
              className="inline-flex items-center whitespace-nowrap rounded-lg border border-primary/20 bg-card/90 px-2 py-1 text-[11.5px] font-medium text-foreground"
            >
              {item}
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-1.5 border-t border-primary/15 pt-3">
        <p className="text-foreground">
          ✨ Turn complex data into clear, powerful, and actionable insights that drive smarter
          business decisions.
        </p>
        <p className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
          <span>🤝 Let&apos;s build something valuable for your business. Connect with me on</span>
          <span className="inline-flex items-center gap-1 text-primary">
            <Mail className="h-4 w-4 shrink-0" />
            {asLink ? (
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="font-semibold text-primary underline-offset-2 hover:underline"
              >
                {CONTACT_EMAIL}
              </a>
            ) : (
              <strong className="font-semibold text-primary">{CONTACT_EMAIL}</strong>
            )}
          </span>
        </p>
      </div>
    </div>
  );
}
