---
name: ui-design-refinement
description: Design and refine web and mobile interfaces using clear visual hierarchy, an 8-point spacing grid, a compact type scale, layered glass, and restrained ambient lighting. Use when creating a visually polished interface, redesigning an existing screen, or asked to make a UI more beautiful, premium, cohesive, or professional.
---

# UI Design Refinement

Use five coordinated design principles to give an interface a clear focal point, consistent rhythm, readable typography, and intentional depth. Adapt the visual treatment to the product, audience, and existing design system.

## Establish the Design Direction

- Identify the screen's purpose, primary user action, most important information, and supporting information.
- For an existing screen, inspect the rendered interface and its design tokens or styles. Preserve the data, content, interactions, navigation, and established brand unless the user requests changes.
- For a new screen, define the hierarchy and shared tokens before styling individual components.

## Apply the Five Principles

### 1. Visual hierarchy

- Give the most important information or action a dominant position and appropriate scale, weight, or contrast.
- Group related content through proximity and alignment. Let secondary information recede through smaller type, softer color, and less visual emphasis while keeping it legible.
- Simplify competing accents, redundant headings, decorative badges, unnecessary borders, and repetitive card containers. Keep meaningful labels and status indicators.
- Establish a clear reading order that works on both narrow and wide screens.

### 2. An 8-point spacing grid

- Use a shared spacing scale, typically 8, 16, 24, 32, 40, 48, 64, and 80 pixels, or the project's established equivalent. Use 4-pixel increments for compact detail and optical adjustments.
- Apply the same spacing tokens to page margins, component padding, gutters, aligned columns, and vertical gaps.
- Use tighter spacing within related groups and more generous separation between sections. Keep repeated components aligned and consistent.
- Adjust margins, columns, and wrapping at responsive breakpoints while maintaining the spacing rhythm.

### 3. A compact type scale

- Consolidate arbitrary font sizes into approximately four core roles. For example, a financial dashboard could use 13 pixels for metadata, 16 for body and labels, 20 for section headings, and 40–56 for the main metric. Choose sizes appropriate for the interface and express them as reusable tokens.
- Use font weight, line height, and color to differentiate text within each role. Keep line heights comfortable and account for longer content, accessibility settings, and narrow viewports.
- Reuse the established typeface where appropriate. Use tabular numerals for aligned totals or metrics when the font supports them.

### 4. Layered glass

- Establish a logical surface order using the background, content surfaces, and floating elements. Make depth communicate grouping, focus, or interaction.
- Where the visual direction supports it, add translucent surfaces, subtle backdrop blur, low-contrast borders, and soft shadows to selected cards, overlays, or navigation elements.
- Use opaque or nearly opaque content surfaces when text or dense data needs a stable background. Provide a legible solid fallback for backdrop effects.
- Keep layering consistent across components and avoid overly transparent, heavily blurred, or multiply stacked surfaces that compete with content.

### 5. Ambient light

- Use restrained, soft gradients or diffused glows around selected focal elements to create atmosphere and dimensionality.
- Choose a small palette derived from the product's brand and surface colors. Keep lighting direction, shadow softness, and highlights coherent.
- Place the strongest visual effects away from important text and controls. Keep backgrounds quiet enough for the hierarchy to remain immediately clear.
- For interfaces that call for a flat, highly utilitarian, or established visual language, interpret ambient light and depth through subtle surface tones and shadows suited to that style.

## Implement and Verify

- Reuse existing components and design tokens. Introduce shared spacing, type, foreground, surface, border, shadow, and accent tokens when the project lacks them.
- Implement the requested screen or redesign in the actual project. For design-review requests, provide specific findings and practical changes tied to the five principles.
- Render representative mobile and desktop viewports when possible. Check the first-glance focal point, alignment, spacing, typography, surface depth, and lighting. Refine any visually inconsistent areas.
- Verify text and interactive-state contrast, keyboard focus, readable information, responsive layout, and working interactions. Ensure decorative effects do not prevent essential content or controls from being used.
- Keep effects lightweight and respect reduced-motion preferences if adding animation.
