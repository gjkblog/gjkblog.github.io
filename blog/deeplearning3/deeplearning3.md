# **深度学习 第三篇：把神经网络写进 Python**

> 观前声明：
> 前两篇分别聊了机器学习、感知机、激活函数和神经网络的大致结构。这一篇就继续往下走，把这些想法落实到 Python 代码里。
>
> 这次重点看 `test.py`：网络怎么搭起来，数据怎么从输入走到输出，预测错了之后又怎么把误差传回去更新参数。
>
> 我还是按照自己的理解来写。反向传播的式子看起来可能有点多，不过我们会从一层一层的计算开始，尽量把每个符号都对应回代码。

### **本篇学习目标**

1. 回顾 `test.py` 里的神经网络结构，并用图画出来
2. 看懂权重、偏置、激活函数在代码里分别是什么
3. 从链式法则推导输出层和隐藏层的梯度
4. 理清训练函数 `analyse_data` 和预测函数 `forecast` 各自做什么
5. 知道目前这份示例能说明什么，以及它还不能说明什么

### **先回顾网络长什么样**

神经网络可以先看作一串接起来的计算。每一层拿到上一层的结果，乘上权重矩阵、加上偏置，再经过激活函数，得到新的结果。

在代码中，网络层数写在 `layer` 里：

```python
layer = [41, 4, 2, 3, 2]
```

这表示输入层有 41 个数，中间有三层，分别有 4、2、3 个节点，最后输出层有 2 个节点。注意，这里的输入层大小不是“原始整数只有 41 位”，而是 `encode_input` 把整数转换成了 41 个 0/1 特征之后的长度。

把代码中的网络画出来，大概是这样：

```text
原始整数
   │
   ▼
encode_input：转换成 41 个二进制特征
   │
   ▼
输入层 a₀（41 个值）
   │  W₁: 4×41，b₁: 4 个值
   ▼
隐藏层 a₁（4 个节点，ReLU）
   │  W₂: 2×4，b₂: 2 个值
   ▼
隐藏层 a₂（2 个节点，ReLU）
   │  W₃: 3×2，b₃: 3 个值
   ▼
隐藏层 a₃（3 个节点，ReLU）
   │  W₄: 2×3，b₄: 2 个值
   ▼
输出层 p（2 个概率，Softmax）
   │
   └──> [是偶数的概率, 是奇数的概率]
```

层与层之间的矩阵形状有一个简单规律：矩阵的行数等于“下一层的节点数”，列数等于“当前层的节点数”。所以第一个权重矩阵是 4 行 41 列，代表 41 个输入分别对 4 个隐藏节点产生影响。

代码把这些权重放在 `exmat` 里，把偏置放在 `deltavec` 里：

```python
exmat = [...]       # 每一层的权重矩阵
deltavec = [...]    # 每一层的偏置向量
```

名字 `deltavec` 不是特别直观，不过在这份程序里它保存的是每层的偏置，并不是反向传播时的误差 delta。反向传播的误差另外放在局部变量 `deltas` 中。

`exmat[i]` 的每一行对应下一层的一个节点；这一行里的每个权重，对应当前层某个节点传过来的影响。计算时就是“每个输入乘上对应权重，再全部加起来”。

这份程序没有使用 NumPy，而是通过 `from fcylib import *` 导入项目里自己写的 `matrix` 和 `vector`。例如，`matrix * vector` 完成矩阵乘向量，`vector + vector` 完成偏置相加。这样写的好处是可以直接观察底层运算；对应的代价是，这些操作需要项目自己的矩阵、向量类支持，不能把它们当成普通 Python 列表来随意替换。

### **神经网络的一层在算什么**

我们用 \(a_l\) 表示第 \(l\) 层的输出，用 \(W_l\) 表示从上一层连到这一层的权重矩阵，用 \(b_l\) 表示偏置。先算加权和：

$$
z_l = W_l a_{l-1}+b_l
$$

再把结果交给激活函数：

$$
a_l = f(z_l)
$$

隐藏层用 ReLU：

$$
\operatorname{ReLU}(z)=\max(0,z)
$$

最后一层用 Softmax，把两个输出转换成总和为 1 的概率：

$$
p_j=\frac{e^{z_j}}{\sum_k e^{z_k}}
$$

代码里的前向计算就是按这个顺序一层层执行：

```python
activations = [encode_input(x)]
preactivations = []

for i in range(len(layer) - 1):
    z = exmat[i] * activations[i] + deltavec[i]
    preactivations.append(z)
    if i == len(layer) - 2:
        activations.append(softmax(z))
    else:
        activations.append(ReLU(z))
```

这里的 `activations` 保存每层经过激活函数后的结果，`preactivations` 保存激活函数之前的 \(z\)。反向传播计算 ReLU 导数时，需要知道某个节点的 \(z\) 是正是负，所以这些中间结果不能随手丢掉。

还有一个小细节：`softmax` 里先减去了输入中的最大值，再取指数。这是为了避免直接计算很大的 \(e^z\) 时出现数值溢出。因为分子分母同时乘上同一个因子，减去最大值不会改变最后的概率。

### **训练和预测是两条不同的流程**

一份最基本的神经网络代码，至少需要处理两件事：

- **训练**：根据输入和正确答案调整权重、偏置。
- **预测**：只用当前权重计算输出，然后选择最可能的类别。

在 `test.py` 里，`analyse_data(x, y)` 负责训练一个样本；`forecast(x)` 负责预测。

#### **训练数据怎么准备**

脚本的训练循环会随机生成一个整数，再根据它的奇偶性准备目标答案：

```python
d = random.randint(66, 1145141919810)
vec_in = vector([float(d)])
vec_out = vector([1.0, 0.0] if d % 2 == 0 else [0.0, 1.0])
analyse_data(vec_in, vec_out)
```

`vec_out` 是 one-hot 向量：偶数对应 `[1.0, 0.0]`，奇数对应 `[0.0, 1.0]`。训练时，网络看到输入和目标答案，更新一次参数。

不过要特别说明，这份代码不是把原始整数直接交给网络。`encode_input` 会先把整数拆成二进制位：

```python
if len(x) != 1:
    raise ValueError("输入必须是只包含一个整数的向量")
number = int(x[0])
if number != x[0]:
    raise ValueError("输入必须是整数")
number = abs(number)
if number >= 2**layer[0]:
    raise ValueError("输入超出当前位数可以表示的范围")
bits = [float((number >> i) & 1) for i in range(layer[0])]
```

例如，整数 13 的二进制是 `1101`。代码按最低位开始放进向量，因此开头几位是 `[1.0, 0.0, 1.0, 1.0, ...]`。而一个整数的奇偶性恰好就在最低位上：最低位为 0 是偶数，为 1 是奇数。

所以，这个输入编码已经把一个非常有用的特征明确交给了网络。它能用来练习矩阵运算、前向传播、反向传播和参数更新；但如果我们的目标是“不给任何相关特征，让网络只看原始数值，自己发现奇偶规律”，当前的 `encode_input` 就不符合这个目标。这个区别最好说清楚，不能把特征工程的效果说成网络凭空发现规律。

这里 41 个输入位能表示绝对值小于 \(2^{41}\) 的整数，编码时还对输入取了绝对值。因此正数和对应的负数会得到相同的特征向量；对于奇偶分类，这不会改变标签，但这是当前编码明确做出的选择。

另外，代码里训练标签由 `d % 2` 生成，这是正常的监督学习：训练程序知道正确答案，并把答案作为标签交给模型。预测时，`forecast` 不会拿真实标签来选答案，而是只看网络算出的两个概率。

### **从损失函数到输出层的导数**

现在进入反向传播。核心问题是：最终输出和正确答案不一样时，怎样算出每个权重应该调整多少？

先把最终输出记作 \(p\)，正确答案记作 \(y\)。这份代码使用 Softmax 输出，并采用它常配套的交叉熵损失来推导梯度：

$$
L=-\sum_j y_j\log(p_j)
$$

如果正确答案是偶数，\(y=[1,0]\)；如果正确答案是奇数，\(y=[0,1]\)。交叉熵会惩罚模型给正确类别分配过低的概率。

Softmax 和交叉熵放在一起求导，可以得到一个很简洁的结果。令 \(z_j\) 是输出层 Softmax 之前的值，则：

$$
\frac{\partial L}{\partial z_j}=p_j-y_j
$$

这就是输出层的误差项，也常记成 \(\delta_j\)：

$$
\delta^{(L)}=p-y
$$

代码对应的就是：

```python
deltas[-1] = activations[-1] - y
```

这里有一个重要前提：这行写法对应的是 Softmax 加交叉熵的组合。代码并没有单独算出并打印 \(L\)，但它直接使用了这组损失函数组合的导数。

### **输出层的权重和偏置怎么求导**

输出层第 \(j\) 个节点的加权和为：

$$
z_j=\sum_k W_{jk}a_k+b_j
$$

这里 \(a_k\) 是上一层第 \(k\) 个节点的输出。根据链式法则：

$$
\frac{\partial L}{\partial W_{jk}}
=\frac{\partial L}{\partial z_j}
  \frac{\partial z_j}{\partial W_{jk}}
=\delta_j a_k
$$

因为 \(\partial z_j/\partial W_{jk}=a_k\)。同样地：

$$
\frac{\partial L}{\partial b_j}
=\frac{\partial L}{\partial z_j}
  \frac{\partial z_j}{\partial b_j}
=\delta_j
$$

梯度下降就是把参数往梯度的反方向更新：

$$
W_{jk}\leftarrow W_{jk}-\text{rate}\cdot\delta_j a_k
$$

$$
b_j\leftarrow b_j-\text{rate}\cdot\delta_j
$$

### **误差如何传回隐藏层**

隐藏层没有直接对应最终答案的标签，但它的输出会影响下一层，下一层又会影响最终预测。因此我们可以从后往前，把误差一层层传回来。

对于隐藏层第 \(k\) 个节点，它对损失的影响有两部分：它会通过连接权重影响下一层的各个节点；同时还要乘上它自己的激活函数导数。写成公式就是：

$$
\delta^{(l)}_k
= f'(z^{(l)}_k)
  \sum_j W^{(l+1)}_{jk}\delta^{(l+1)}_j
$$

在这里，隐藏层使用 ReLU，它的导数可以写成：

$$
\operatorname{ReLU}'(z)=
\begin{cases}
1,&z>0\\
0,&z\leq 0
\end{cases}
$$

直觉上，如果某个节点的 \(z\) 小于等于 0，ReLU 把它输出成 0，这个位置的局部导数也取 0；如果 \(z\) 大于 0，输出跟输入一起变化，导数就是 1。

把误差传回隐藏层，再求这一层权重的梯度，最后更新参数，这就是反向传播。它没有另外发明一套神秘规则，本质上是在整张计算图上反复使用链式法则。

### **把推导对应回 `analyse_data`**

先看隐藏层误差的代码：

```python
for i in range(len(layer) - 2, 0, -1):
    deltas[i] = vector([
        sum(exmat[i][j][k] * deltas[i + 1][j]
            for j in range(layer[i + 1]))
        * (1.0 if preactivations[i - 1][k] > 0 else 0.0)
        for k in range(layer[i])
    ])
```

这里的循环从靠近输出的隐藏层往输入方向走。`exmat[i][j][k]` 是从当前隐藏层第 \(k\) 个节点连到下一层第 \(j\) 个节点的权重；`deltas[i + 1][j]` 是下一层第 \(j\) 个节点的误差。把所有下一层的影响加起来，再乘 ReLU 的导数，就得到当前节点的误差。

然后是权重和偏置的更新：

```python
for i in range(len(exmat)):
    for j in range(layer[i + 1]):
        for k in range(layer[i]):
            exmat[i][j].data[k] -= (
                rate * deltas[i + 1][j] * activations[i][k]
            )
        deltavec[i].data[j] -= rate * deltas[i + 1][j]
```

`deltas[i + 1][j]` 是下一层节点的误差，`activations[i][k]` 是这一层传过来的输入。两者相乘就是对应权重的梯度；偏置的梯度就是节点误差本身。

代码的 `rate` 是固定学习率，目前设为 `0.05`。每次调用 `analyse_data` 只用一个样本更新一次参数，因此这属于单样本的随机梯度下降写法。完整脚本重复调用很多次，就会不断抽取样本、更新参数。

### **预测函数 `forecast`**

预测不需要目标答案，也不应该更新参数。它只需要把输入从第一层一路传到最后一层：

```python
def forecast(x):
    unit[0] = encode_input(x)
    # 逐层计算隐藏层
    ...
    # 最后一层计算 Softmax 概率
    ...
    # 找概率最大的类别并返回
```

最后两个输出分别对应“是偶数”和“是奇数”。程序比较两个概率，概率较大的那一项就是预测类别。

所以，训练和预测最大的区别是：训练有真实答案，会计算误差并更新权重；预测没有真实答案，只做前向计算并返回结果。

### **从零拼起时，代码至少要有哪些部分**

如果把 `test.py` 拆成几个职责，大致可以分成下面这些：

1. **网络结构和参数**：`layer`、`exmat`、`deltavec`，说明每层大小并保存要训练的参数。
2. **激活函数**：隐藏层的 ReLU、输出层的 Softmax。
3. **输入和标签处理**：把原始输入转换成网络接收的格式，并把正确类别转换成目标向量。
4. **训练函数**：前向计算、计算输出误差、反向传播、更新参数。
5. **预测函数**：只前向计算，再把最大概率对应的类别返回。
6. **训练与交互入口**：生成或读取训练样本，循环调用训练函数；训练完后读取用户输入并调用预测函数。

有了这个拆分，程序就不会把“网络怎么算”“参数怎么学”“用户怎么输入”全塞进一个函数里。之后换数据集或换网络结构，也比较容易定位要改的地方。

### **这份示例还需要注意什么**

首先，`analyse_data` 只检查了目标向量的长度，没有检查它是不是合法的 one-hot 向量。训练时应确保输入和标签的维度、数值范围都符合预期。

其次，脚本没有记录训练损失，也没有留出验证集或测试集。它能运行并输出一个类别，不等于已经证明模型泛化得很好。比较严谨的实验还要固定数据划分，记录训练过程中的损失，并用训练时没见过的数据评估准确率。

再次，初始化权重时用了固定种子 `random.Random(0)`，但生成训练整数时用的是没有固定种子的 `random`。因此初始权重是可复现的，训练样本序列却不一定每次相同。

最后，这份代码把权重、偏置和预测用的 `unit` 放在全局变量里，适合当前这个小实验。更大的程序通常会把这些参数和方法封装到一个网络类里，也会把数据、训练配置和模型状态分开管理。

### **结语**

这一篇把前两篇里讲到的网络结构和梯度下降，接到了实际代码上。前向传播负责从输入算出预测，损失函数衡量预测和答案之间的差距，反向传播用链式法则把误差传回每一层，梯度下降再更新权重和偏置。

如果只记一个最核心的流程，可以记成：

```text
输入样本
   ↓
前向传播，算出预测
   ↓
和目标答案比较，得到误差
   ↓
反向传播，算出每个参数的梯度
   ↓
梯度下降更新参数
   ↓
重复以上过程
```

`test.py` 是一个适合理解流程的手写版本。它把许多框架替我们做的事情都展开了，因此能看到每个参数怎样参与计算、误差怎样传回来。不过它仍然是一个练习程序：没有完整的评估流程，也没有把网络封装成通用库。

另外，当前奇偶示例使用了二进制输入编码，最低位本身就和奇偶性直接相关。它适合拿来练习神经网络的训练代码，但不能证明网络在完全未知特征的情况下，从原始整数中自己发现了规律。做机器学习实验时，清楚地区分“模型学到的东西”和“我们提前提供的特征”，这点也很重要。

> 本文是个人学习记录，推导和代码都尽量按入门方式展开。若有不准确的地方，欢迎指出与讨论。

### **附录代码**

> 下面的代码是我本次学习的写作，这里并没有使用Numpy，而是自己手写了向量与矩阵类

```python
from fcylib import*
import math
import random

layer=[41,4,2,3,2]
initializer=random.Random(0)
exmat=[]
for i in range(len(layer)-1):
    scale=math.sqrt(2.0/layer[i]) if i<len(layer)-2 else math.sqrt(1.0/layer[i])
    exmat.append(matrix([
        [initializer.uniform(-scale,scale) for _ in range(layer[i])]
        for _ in range(layer[i+1])
    ]))
deltavec=[vector([0.0 for _ in range(layer[i+1])])for i in range(len(layer)-1)]

unit:list=[vector([0 for j in range(layer[i])])for i in range(len(layer))]
rate=0.05

output=["是偶数","是奇数"]

class UnsupportedTypeError(Exception):
    pass

def ReLU(x):
    if(isinstance(x,vector)):
        res=vector([max(0,x.data[i])for i in range(0,len(x.data))])
        return res
    if(isinstance(x,float)):
        return max(0,x)

def softmax(x):
    if(isinstance(x,vector)):
        max_value=max(x.data)
        exp_values=[math.exp(x.data[i]-max_value)for i in range(0,len(x.data))]
        sumexp=sum(exp_values)
        res=vector([exp_values[i]/sumexp for i in range(0,len(exp_values))])
        return res
    raise UnsupportedTypeError("softmax 只支持 vector 类型的参数")

def encode_input(x:vector)->vector:
    if(len(x)!=1):
        raise ValueError("输入必须是只包含一个整数的向量")
    number=int(x[0])
    if(number!=x[0]):
        raise ValueError("输入必须是整数")
    number=abs(number)
    if(number>=2**layer[0]):
        raise ValueError(f"输入绝对值必须小于 {2**layer[0]}")
    return vector([float((number>>i)&1)for i in range(layer[0])])

def analyse_data(x:vector,y:vector):
    #训练，调整权重矩阵与偏置向量，使得输入向量 x 对应的输出向量接近目标向量 y
    if(len(y)!=layer[-1]):
        raise ValueError("目标向量维度必须与输出层大小相同")

    activations=[encode_input(x)]
    preactivations=[]
    for i in range(len(layer)-1):
        z=exmat[i]*activations[i]+deltavec[i]
        preactivations.append(z)
        activations.append(softmax(z) if i==len(layer)-2 else ReLU(z))

    deltas=[None for _ in layer]
    deltas[-1]=activations[-1]-y
    for i in range(len(layer)-2,0,-1):
        deltas[i]=vector([
            (sum(exmat[i][j][k]*deltas[i+1][j] for j in range(layer[i+1])))
            * (1.0 if preactivations[i-1][k]>0 else 0.0)
            for k in range(layer[i])
        ])

    for i in range(len(exmat)):
        for j in range(layer[i+1]):
            for k in range(layer[i]):
                exmat[i][j].data[k]-=rate*deltas[i+1][j]*activations[i][k]
            deltavec[i].data[j]-=rate*deltas[i+1][j]


def forecast(x:vector):
    unit[0]=encode_input(x)
    fin=len(layer)-1
    for i in range(1,fin):
        unit[i]=ReLU(exmat[i-1]*unit[i-1]+deltavec[i-1])
    unit[fin]=softmax(exmat[fin-1]*unit[fin-1]+deltavec[fin-1])
    id=0
    for i in range(len(unit[fin])):
        if(unit[fin][i]>unit[fin][id]):
            id=i
    return output[id]

if __name__=="__main__":
    for i in range(50000):
        d=random.randint(66,1145141919810)
        vec_in=vector([float(d)])
        vec_out=vector([1.0,0.0] if d%2==0 else [0.0,1.0])
        analyse_data(vec_in,vec_out)
    while True:
        x=int(input("输入一个整数，作为输入向量的第一个元素"))
        data_in=vector([float(x)])
        data_out=forecast(data_in)
        print(data_out)
```
