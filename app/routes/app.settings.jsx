import { json } from "@remix-run/node";
import { useLoaderData, useSubmit, useNavigation } from "@remix-run/react";
import { useState } from "react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  InlineStack,
  Text,
  TextField,
  Select,
  Checkbox,
  Button,
  Banner,
  Box,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const { shop } = session;

  let settings = await prisma.appSettings.findUnique({ where: { shop } });
  if (!settings) {
    settings = {
      headingText: "You might also like",
      maxProducts: 2,
      useNativeFallback: true,
    };
  }

  return json({ settings });
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const { shop } = session;
  const formData = await request.formData();

  await prisma.appSettings.upsert({
    where: { shop },
    create: {
      shop,
      headingText: formData.get("headingText") || "You might also like",
      maxProducts: parseInt(formData.get("maxProducts") || "2", 10),
      useNativeFallback: formData.get("useNativeFallback") === "true",
    },
    update: {
      headingText: formData.get("headingText") || "You might also like",
      maxProducts: parseInt(formData.get("maxProducts") || "2", 10),
      useNativeFallback: formData.get("useNativeFallback") === "true",
    },
  });

  return json({ ok: true, saved: true });
};

export default function Settings() {
  const { settings } = useLoaderData();
  const submit = useSubmit();
  const navigation = useNavigation();

  const [headingText, setHeadingText] = useState(settings.headingText);
  const [maxProducts, setMaxProducts] = useState(String(settings.maxProducts));
  const [useNativeFallback, setUseNativeFallback] = useState(
    settings.useNativeFallback
  );
  const [saved, setSaved] = useState(false);

  const isLoading = navigation.state === "submitting";

  const handleSave = () => {
    submit(
      {
        headingText,
        maxProducts,
        useNativeFallback: String(useNativeFallback),
      },
      { method: "post" }
    );
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <Page
      title="Settings"
      primaryAction={{
        content: "Save",
        onAction: handleSave,
        loading: isLoading,
      }}
    >
      {saved && !isLoading && (
        <Box paddingBlockEnd="400">
          <Banner tone="success" onDismiss={() => setSaved(false)}>
            Settings saved. These will apply in your checkout extension.
          </Banner>
        </Box>
      )}

      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="400">
              <Text variant="headingMd" as="h2">
                Extension Display Settings
              </Text>
              <Text variant="bodySm" tone="subdued">
                These values configure the checkout UI extension. After saving,
                you may also need to re-deploy the extension via{" "}
                <code>shopify app deploy</code> or update settings in the checkout
                editor.
              </Text>

              <TextField
                label="Heading text"
                value={headingText}
                onChange={setHeadingText}
                helpText="Shown above the recommended product(s) in the checkout."
                autoComplete="off"
              />

              <Select
                label="Maximum products to show"
                options={[
                  { label: "1", value: "1" },
                  { label: "2", value: "2" },
                  { label: "3", value: "3" },
                  { label: "4", value: "4" },
                ]}
                value={maxProducts}
                onChange={setMaxProducts}
                helpText="How many upsell products to display at checkout."
              />

              <Checkbox
                label="Use Shopify's native recommendations as fallback"
                checked={useNativeFallback}
                onChange={setUseNativeFallback}
                helpText="When no manual upsell rule matches the cart, Shopify's productRecommendations API is used automatically."
              />
            </BlockStack>
          </Card>
        </Layout.Section>

        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="300">
              <Text variant="headingMd" as="h2">
                After saving
              </Text>
              <BlockStack gap="200">
                <Text variant="bodySm">
                  <strong>1.</strong> Go to your Shopify admin →{" "}
                  <strong>Settings → Checkout</strong>.
                </Text>
                <Text variant="bodySm">
                  <strong>2.</strong> Click <strong>Customize</strong> to open
                  the checkout editor.
                </Text>
                <Text variant="bodySm">
                  <strong>3.</strong> Click <strong>Add block</strong> and search
                  for <em>Checkout Upsell</em>.
                </Text>
                <Text variant="bodySm">
                  <strong>4.</strong> Place the block where you want — e.g.,
                  below the cart summary.
                </Text>
                <Text variant="bodySm">
                  <strong>5.</strong> Save the checkout template.
                </Text>
              </BlockStack>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
