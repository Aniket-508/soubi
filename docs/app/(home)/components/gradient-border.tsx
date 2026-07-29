export const GradientBorder = function GradientBorder() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit]"
      style={{
        WebkitMask:
          "linear-gradient(white, white) content-box, linear-gradient(white, white)",
        WebkitMaskComposite: "xor",
        background:
          "linear-gradient(to bottom, var(--ds-gray-alpha-400), transparent)",
        mask: "linear-gradient(white, white) content-box, linear-gradient(white, white)",
        maskComposite: "exclude",
        padding: "1px",
      }}
    />
  );
};
