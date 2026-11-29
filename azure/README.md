# Azure

`deploy.sh` deploys ErgoHub to an existing Azure Kubernetes Service cluster, using images already pushed to Azure Container Registry. It has not been run since the redesign, and there is no active deployment.

## What the script does

1. Checks that the Azure CLI and kubectl are available and fetches the cluster credentials.
2. Installs the nginx ingress controller and cert-manager.
3. Creates a Let's Encrypt ClusterIssuer.
4. Applies the manifests from [kubernetes/](../kubernetes/README.md).
5. Waits for the external IP address and prints the DNS steps.

## Prerequisites

- An Azure subscription with a resource group, an AKS cluster and a container registry
- Azure CLI, signed in with `az login`
- `kubectl`
- Backend and frontend images in the registry
- A domain name; the original setup used DuckDNS
- The `freelance-secrets` Secret, as described in the Kubernetes guide
- Optional: the `OAUTH_<PROVIDER>_CLIENT_ID` and `_CLIENT_SECRET` keys of that Secret, for sign-in with Google, GitHub or Microsoft (see the Kubernetes guide)

## Usage

Edit the resource names and domain at the top of the script, and the host names in `kubernetes/ingress.yml`. Then run:

```bash
export LETSENCRYPT_EMAIL=you@example.com
cd azure && ./deploy.sh
```

Use your DuckDNS token only on your own command line. Never commit it.
