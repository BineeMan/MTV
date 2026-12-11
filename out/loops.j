.class public final loops
.super java/lang/Object

.method public <init>()V
    .limit stack 1
    .limit locals 1
    aload 0
    invokespecial java/lang/Object/<init>()V
    return
.end method

.method public static main()I
    .limit stack 16
    .limit locals 5
    iconst_0
    istore 0
    iconst_0
    istore 1
    iconst_0
    istore 0
    iconst_1
    istore 1
while_cond_0:
    iload 1
    iconst_5
    if_icmple __cmp_true_0
    iconst_0
    goto __cmp_end_0
__cmp_true_0:
    iconst_1
__cmp_end_0:
    istore 2
    iload 2
    ifeq while_end_1
    iload 0
    iload 1
    iadd
    istore 3
    iload 3
    istore 0
    iload 1
    iconst_1
    iadd
    istore 4
    iload 4
    istore 1
    goto while_cond_0
while_end_1:
    iload 0
    ireturn
.end method

.method public static main([Ljava/lang/String;)V
    .limit stack 4
    .limit locals 1
    getstatic java/lang/System/out Ljava/io/PrintStream;
    invokestatic loops/main()I
    invokevirtual java/io/PrintStream/println(I)V
    return
.end method
