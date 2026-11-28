# Jenkins

Declarative pipelines for building, testing and deploying ErgoHub. They reflect the original delivery environment and have not been re-run since the redesign.

## Pipelines

| File | Component | Deploys with |
|---|---|---|
| `Jenkinsfile-backend` | API | Azure CLI and kubectl, to AKS |
| `Jenkinsfile-backend-ansible` | API | Ansible, to AKS |
| `Jenkinsfile-backend-minikube` | API | Minikube |
| `Jenkinsfile-frontend` | Web application | Azure CLI and kubectl, to AKS |
| `Jenkinsfile-frontend-ansible` | Web application | Ansible, to AKS |
| `Jenkinsfile-frontend-minikube` | Web application | Minikube |

The backend pipelines compile, run unit and integration tests, package the application, build and push an image, deploy it and check the result. The frontend pipelines install dependencies, lint, test, build, run a dependency audit and then follow the same delivery steps.

## Running Jenkins locally

```bash
docker compose -f docker/docker-compose.yml --profile ci up -d --build
```

Jenkins is then available at http://localhost:8081. The initial password is printed in the container log.

## Setup

1. Define the tools named `Maven 3` and `JDK 21 Linux` under *Manage Jenkins, Tools*.
2. Add the credentials your pipeline uses:

| Credential ID | Type | Used by |
|---|---|---|
| `azure-client-id`, `azure-client-secret`, `azure-tenant-id` | Secret text | Azure pipelines |
| `docker-hub-credentials` | Username and password | Minikube pipelines |
| `kubeconfig-secret` | Secret file | Minikube pipelines |

3. Create a pipeline job from this repository and point *Script Path* at one of the files above.
4. Replace the registry, resource group and cluster names with your own.
