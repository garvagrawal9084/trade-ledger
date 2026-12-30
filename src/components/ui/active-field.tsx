import { Host, Switch } from "@expo/ui";
import { Text, View } from "react-native";

type Props = { active: boolean; onChange: (active: boolean) => void; disabled?: boolean };

export function ActiveField({ active, onChange, disabled }: Props) {
  return (
    <View className="gap-2 rounded-xl border border-line bg-panel p-4 dark:border-line-dark dark:bg-panel-dark">
      <Host matchContents={{ vertical: true }} style={{ width: "100%" }}>
        <Switch label="Active" value={active} onValueChange={onChange} disabled={disabled} testID="active-switch" />
      </Host>
      <Text className="text-sm leading-5 text-muted dark:text-muted-dark">
        {active ? "Available for new transactions." : "Hidden from active selections. Saved records remain available."}
      </Text>
    </View>
  );
}
