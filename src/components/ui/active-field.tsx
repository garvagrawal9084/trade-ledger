import { Host, Switch } from "@expo/ui";
import { Text } from "react-native";
import { FormSection } from "./form-section";

type Props = { active: boolean; onChange: (active: boolean) => void; disabled?: boolean };

export function ActiveField({ active, onChange, disabled }: Props) {
  return (
    <FormSection title="Availability">
      <Host matchContents={{ vertical: true }} style={{ width: "100%" }}>
        <Switch label="Active" value={active} onValueChange={onChange} disabled={disabled} testID="active-switch" />
      </Host>
      <Text className="text-sm leading-5 text-muted dark:text-muted-dark">
        {active ? "Available for new transactions." : "Hidden from active selections. Saved records remain available."}
      </Text>
    </FormSection>
  );
}
