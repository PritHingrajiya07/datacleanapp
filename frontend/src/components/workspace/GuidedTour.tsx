import * as React from "react";

import { Button, Modal } from "@/components/ui/primitives";

const TOUR_STORAGE_KEY = "dataclean_tour_seen_v1";

const TOUR_STEPS = [
  {
    title: "1. Pick a cleaning operation",
    body: "Choose from 17 cleaning tools in the Operations list (on the left, or the Operations button on small screens). Press Ctrl+K to search, or use Quick Clean All for a 1-click cleanup.",
  },
  {
    title: "2. Configure & Preview before applying",
    body: "Select the columns to change, then click Preview Changes. Changed cells are highlighted in the table so you can check them before you click Apply.",
  },
  {
    title: "3. Undo, Redo & Reset anytime",
    body: "Every step can be undone (up to 25 steps, Ctrl+Z / Ctrl+Shift+Z). You can also reset to your original file, or switch Excel sheets from the top bar.",
  },
  {
    title: "4. Export & Privacy",
    body: "Download your cleaned data as Excel, CSV, or both. Your data is private to this browser tab and is deleted when you close the site, after 1 hour of inactivity, or any time with Delete Data.",
  },
];

export function GuidedTour({ active }: { active: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [stepIndex, setStepIndex] = React.useState(0);

  React.useEffect(() => {
    if (!active) return;
    if (!localStorage.getItem(TOUR_STORAGE_KEY)) {
      setOpen(true);
    }
  }, [active]);

  const finish = () => {
    localStorage.setItem(TOUR_STORAGE_KEY, "1");
    setOpen(false);
  };

  const step = TOUR_STEPS[stepIndex];

  return (
    <Modal
      open={open}
      onOpenChange={(v) => {
        if (!v) finish();
      }}
      title={step.title}
      description={`Quick Tour (${stepIndex + 1} of ${TOUR_STEPS.length})`}
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-muted-foreground">{step.body}</p>
        <div className="flex items-center justify-between pt-2">
          <Button variant="ghost" size="sm" onClick={finish}>
            Skip tour
          </Button>
          <div className="flex gap-2">
            {stepIndex > 0 && (
              <Button variant="outline" size="sm" onClick={() => setStepIndex((i) => i - 1)}>
                Back
              </Button>
            )}
            {stepIndex < TOUR_STEPS.length - 1 ? (
              <Button variant="primary" size="sm" onClick={() => setStepIndex((i) => i + 1)}>
                Next
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={finish}>
                Start Cleaning
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
