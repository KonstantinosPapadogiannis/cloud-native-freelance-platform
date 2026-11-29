# Ansible

Playbooks that automate the deployment of ErgoHub to Docker, Kubernetes, Minikube and Azure Kubernetes Service. They reflect the environment the project was originally deployed to and have not been re-run since the redesign. Review the variables in `inventory.yml` before using them.

## Playbooks

| Playbook | Target |
|---|---|
| `deploy-docker.yml` | Docker Compose on the local machine |
| `setup-vm.yml` | Installs Docker, Java, Node.js and PostgreSQL on a fresh Linux host |
| `deploy-kubernetes.yml` | Kubernetes, as called from the pipelines |
| `deploy-kubernetes-minikube.yml` | Minikube |
| `deploy-azure-k8s.yml` | Azure Kubernetes Service |
| `deploy-k8s.yml`, `deploy-k8s-fixed.yml`, `deploy-k8s-full.yml`, `deploy-k8s-simple.yml` | Earlier Kubernetes variants, kept for reference |
| `deploy-all.yml` | Selects a target through `deploy_env`; it uses the `include` keyword, which recent Ansible releases no longer support |

## Requirements

- Ansible
- Docker with the Compose plugin, for the Docker playbook
- `kubectl`, a working kubeconfig and the Python `kubernetes` library, for the cluster playbooks

## Usage

```bash
cd ansible
ansible-playbook -i inventory.yml deploy-docker.yml
ansible-playbook -i inventory.yml deploy-kubernetes.yml
```

The Docker playbook expects `docker/.env` with a `JWT_SECRET`. It starts the default services only, not the optional Compose profiles. The cluster playbooks expect the `freelance-secrets` Secret to exist; see the [Kubernetes guide](../kubernetes/README.md). Provider sign-in keys (`OAUTH_<PROVIDER>_CLIENT_ID` and `_CLIENT_SECRET`) go in `docker/.env` for the Docker playbook and in that Secret for the cluster playbooks, including `deploy-k8s-full.yml`; both are optional.

## Configuration

`inventory.yml` defines the namespace, container registries, image names, Azure resource names and placeholder passwords. Override them on the command line with `-e name=value`, or keep real secrets in an Ansible Vault file.
