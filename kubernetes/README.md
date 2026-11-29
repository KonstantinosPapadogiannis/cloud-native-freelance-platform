# Kubernetes

Manifests that run ErgoHub in the `freelance` namespace. They were written for a specific cluster, registry and domain, and have not been run against a live cluster since the application was redesigned. Treat them as a starting point and review them before use.

## Manifests

| File | Contents |
|---|---|
| `namespace.yml` | The `freelance` namespace |
| `configmap.yml` | Non-secret configuration |
| `secret.example.yml` | Template for the `freelance-secrets` Secret |
| `postgres-deployment.yml` | PostgreSQL and its service |
| `minio-deployment.yml` | MinIO object storage |
| `mailhog-deployment.yml` | MailHog mail capture |
| `backend-deployment.yml` | API, using a Docker Hub image |
| `backend-deployment-azure.yml` | API, using an Azure Container Registry image |
| `frontend-deployment.yml` | Web application |
| `nginx-configmap.yml`, `nginx-k8s.conf` | nginx configuration for the frontend |
| `ingress.yml` | Ingress with TLS certificates from cert-manager |
| `frontend-deployment-current.yml`, `deployment.yml` | Earlier definitions, kept for reference |
| `deploy.sh` | Applies the main manifests in order |

## Before you deploy

1. Build and push your own backend and frontend images, then update the `image` fields.
2. Replace the host names in `ingress.yml` with your domain. The allowed browser origins are defined in the backend's security configuration, so add your domain there before building the image.
3. For sign-in with Google, GitHub or Microsoft, fill the `OAUTH_<PROVIDER>_CLIENT_ID` and `OAUTH_<PROVIDER>_CLIENT_SECRET` keys of the Secret, set `APP_BASE_URL` in `configmap.yml` to your public address and register `<APP_BASE_URL>/api/oauth/<provider>/callback` with each provider (`google`, `github`, `microsoft`). Empty keys leave a provider off.
4. Install an nginx ingress controller and cert-manager, and create a `letsencrypt-prod` ClusterIssuer. [azure/deploy.sh](../azure/deploy.sh) shows one way to do this.

## Deploy

```bash
cp kubernetes/secret.example.yml kubernetes/secret.yml    # then fill in real values
kubectl apply -f kubernetes/namespace.yml
kubectl apply -f kubernetes/secret.yml
cd kubernetes && ./deploy.sh
```

`deploy.sh` does not create the Secret, so apply it first as shown. Keep `secret.yml` out of version control. The closing message of the script mentions `freelance.local`; the address that actually applies is the one defined in `ingress.yml`.

## Check and remove

```bash
kubectl get pods,svc,ingress -n freelance
kubectl logs -n freelance deployment/backend
kubectl delete namespace freelance        # removes everything, including data
```
